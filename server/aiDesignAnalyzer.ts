import { GoogleGenAI } from '@google/genai';
import type { AiDesignTheme } from '../src/types/design.ts';
import {
  ALLOWED_AI_BUTTON_STYLES,
  ALLOWED_AI_FONT_FAMILIES,
  ALLOWED_AI_LAYOUT_MODES,
  ALLOWED_AI_SHADOW_PRESETS,
  parseAiThemeJsonResponse,
} from '../src/utils/aiDesignTheme.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'AI Design Analyzer is not configured yet. Please check GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

const DESIGN_THEME_JSON_SCHEMA = {
  type: 'object',
  properties: {
    styleName: {
      type: 'string',
      description: 'Short 2-4 word visual theme name describing the design aesthetic.',
    },
    moodSummary: {
      type: 'string',
      description: 'One concise sentence summarizing the palette, cards, typography, and layout feel.',
    },
    headerBgStart: { type: 'string', description: 'Hex color (#RRGGBB) for top header gradient start.' },
    headerBgEnd: { type: 'string', description: 'Hex color (#RRGGBB) for top header gradient end.' },
    headerTextColor: { type: 'string', description: 'High-contrast hex color (#RRGGBB) for header text/icons.' },
    canvasBgStart: { type: 'string', description: 'Hex color (#RRGGBB) for page background gradient top.' },
    canvasBgMid: { type: 'string', description: 'Hex color (#RRGGBB) for page background gradient middle.' },
    canvasBgEnd: { type: 'string', description: 'Hex color (#RRGGBB) for page background gradient bottom.' },
    cardBgColor: { type: 'string', description: 'Hex color (#RRGGBB) for primary card surfaces.' },
    cardBorderColor: { type: 'string', description: 'Hex color (#RRGGBB) for subtle card border/outline accent.' },
    cardShadow: {
      type: 'string',
      enum: [...ALLOWED_AI_SHADOW_PRESETS],
      description: 'Card shadow elevation intensity.',
    },
    cardRadiusPx: { type: 'integer', description: 'Card corner radius in px (0-40).' },
    cardPaddingPx: { type: 'integer', description: 'Inner card padding in px (8-32).' },
    cardGapPx: { type: 'integer', description: 'Vertical/grid gap between cards in px (4-28).' },
    headingColor: { type: 'string', description: 'High-contrast hex color (#RRGGBB) for main page headings.' },
    bodyTextColor: { type: 'string', description: 'Readable hex color (#RRGGBB) for body/service labels inside cards.' },
    priceColor: { type: 'string', description: 'Accent hex color (#RRGGBB) for bold prices and key highlights.' },
    badgeBgColor: { type: 'string', description: 'Hex color (#RRGGBB) for discount/promo badge background.' },
    badgeTextColor: { type: 'string', description: 'High-contrast hex color (#RRGGBB) for badge text.' },
    buttonBgColor: { type: 'string', description: 'Hex color (#RRGGBB) for primary CTA buttons.' },
    buttonTextColor: { type: 'string', description: 'High-contrast hex color (#RRGGBB) for primary CTA button label.' },
    buttonStyle: {
      type: 'string',
      enum: [...ALLOWED_AI_BUTTON_STYLES],
      description: 'Primary button shape style.',
    },
    buttonRadiusPx: { type: 'integer', description: 'Button corner radius in px (0-999).' },
    displayFont: {
      type: 'string',
      enum: ALLOWED_AI_FONT_FAMILIES.map((f) => f.id),
      description: 'Closest matching heading font style from the allowlist.',
    },
    bodyFont: {
      type: 'string',
      enum: ALLOWED_AI_FONT_FAMILIES.map((f) => f.id),
      description: 'Closest matching body/card font style from the allowlist.',
    },
    headingSizePx: { type: 'integer', description: 'Heading font size in px (18-40).' },
    cardTitleSizePx: { type: 'integer', description: 'Card title font size in px (12-24).' },
    priceSizePx: { type: 'integer', description: 'Price text font size in px (12-28).' },
    layoutMode: {
      type: 'string',
      enum: [...ALLOWED_AI_LAYOUT_MODES],
      description: 'Dominant item layout: list (full-width stacked cards), compact (dense rows), or grid (multi-column cards).',
    },
  },
  required: [
    'styleName',
    'moodSummary',
    'headerBgStart',
    'headerBgEnd',
    'headerTextColor',
    'canvasBgStart',
    'canvasBgMid',
    'canvasBgEnd',
    'cardBgColor',
    'cardBorderColor',
    'cardShadow',
    'cardRadiusPx',
    'cardPaddingPx',
    'cardGapPx',
    'headingColor',
    'bodyTextColor',
    'priceColor',
    'badgeBgColor',
    'badgeTextColor',
    'buttonBgColor',
    'buttonTextColor',
    'buttonStyle',
    'buttonRadiusPx',
    'displayFont',
    'bodyFont',
    'headingSizePx',
    'cardTitleSizePx',
    'priceSizePx',
    'layoutMode',
  ],
};

const SYSTEM_INSTRUCTION = [
  'You are an expert UI/UX visual design token extractor.',
  'Analyze the uploaded UI screenshot or design reference image and extract ONLY its visual styling system: header gradient/color, background canvas gradient/color, card surface color/border/shadow/radius/padding/spacing, heading/body/price/badge/button colors, button shape, typography family approximation & sizes, and layout mode.',
  'NEVER copy, mention, or imitate any third-party brand names, logos, phone numbers, prices, or text from the screenshot.',
  'Ensure strong WCAG-friendly contrast for headerTextColor on headerBgStart/End, headingColor on canvasBgStart, bodyTextColor and priceColor on cardBgColor, badgeTextColor on badgeBgColor, and buttonTextColor on buttonBgColor.',
  'Use only valid 6-digit uppercase hex colors (#RRGGBB). Output only structured JSON matching the provided schema.',
].join(' ');

export async function analyzeReferenceDesignImage(params: {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64Data: string;
  sourceImageLabel?: string;
}): Promise<AiDesignTheme> {
  const ai = getGeminiClient();
  const safeLabel = String(params.sourceImageLabel || '').trim().slice(0, 100);

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: SYSTEM_INSTRUCTION,
    input: [
      {
        type: 'image',
        mime_type: params.mimeType,
        data: params.base64Data,
      },
      {
        type: 'text',
        text: 'Inspect this reference UI screenshot carefully and extract its exact visual design system (colors, gradients, card geometry, shadow depth, spacing, typography style/sizes, button shape, discount badge color, and layout mode) so we can recreate a responsive matching theme while preserving our own brand identity and content.',
      },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: DESIGN_THEME_JSON_SCHEMA,
    },
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
  });

  const outputText = interaction.output_text?.trim() || '';
  return parseAiThemeJsonResponse(outputText, safeLabel);
}
