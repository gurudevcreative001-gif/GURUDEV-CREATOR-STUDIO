import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Edit3,
  QrCode,
  ReceiptText,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { useLoading } from '../context/LoadingContext';
import { DESIGN_SIZE_PRESETS } from '../data/seedCatalog';
import { submitCustomerOrder } from '../services/firebaseService';
import { uploadCustomerOrderMedia } from '../utils/mediaUpload';
import { BouncingDots } from './Loaders';
import { SafeImage } from './SafeImage';
import { ServiceIcon } from './ServiceIcon';
import {
  DESIGN_LANGUAGES,
  PAYMENT_METHOD_OPTIONS,
  type ConfirmedOrderSummary,
  type DesignLanguage,
  type PaymentMethodOption,
  type PromotionalOffer,
  type ServiceItem,
  type SiteSettings,
} from '../types/design';
import {
  normalizeCategoryConfigList,
  resolveServiceCategoryId,
} from '../utils/categoryUtils';
import {
  buildWhatsAppUrl,
  formatIndianWhatsAppNumber,
  formatPriceINR,
  formatWhatsAppMessage,
  generateOrderId,
  saveAuthorizedTrackingKey,
  validateDesignDetailsInput,
  validateFileSelection,
  validateOrderInput,
  type OrderValidationErrors,
} from '../utils/orderUtils';
import { calculateSelectiveServicePricing } from '../utils/pricing';
import { formatPriceExactINR } from '../utils/servicePackages';
import {
  applyPromoOfferToPayable,
  findActiveOfferByPromoCode,
  formatPromoDiscountBadge,
  sanitizePromoCode,
} from '../utils/promoOfferUtils';
import { resolveAssetUrl } from '../utils/assetUrl';

interface SelectedFileItem {
  id: string;
  file: File;
  previewUrl: string;
  progress: number;
  uploading?: boolean;
  uploadError?: string;
  uploadedUrl?: string;
}

interface OrderAndPaymentPageProps {
  step: 'order-form' | 'payment';
  selectedService: ServiceItem | null;
  services: ServiceItem[];
  settings: SiteSettings;
  activePromoOffers?: PromotionalOffer[];
  initialPromoCode?: string;
  onBackToServices: () => void;
  onProceedToPayment: () => void;
  onBackToOrderForm: () => void;
  onOrderConfirmed: (summary: ConfirmedOrderSummary) => void;
}

interface RazorpayCheckoutResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, cb: (payload: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector('script[data-razorpay-checkout="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpayCheckout = 'true';
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export const OrderAndPaymentPage: React.FC<OrderAndPaymentPageProps> = ({
  step,
  selectedService: initialService,
  services,
  settings,
  activePromoOffers = [],
  initialPromoCode = '',
  onBackToServices,
  onProceedToPayment,
  onBackToOrderForm,
  onOrderConfirmed,
}) => {
  const { startLoading, stopLoading, withLoading } = useLoading();
  const enabledServices = useMemo(
    () =>
      services
        .filter((s) => s.enabled && s.isActive !== false)
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [services]
  );

  const liveCategories = useMemo(
    () => normalizeCategoryConfigList(settings.categories).filter((c) => c.enabled !== false),
    [settings.categories]
  );

  // Step 1: Order Form State
  const [customerName, setCustomerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState(() => {
    if (initialService) {
      return resolveServiceCategoryId(initialService, liveCategories);
    }
    if (enabledServices[0]) {
      return resolveServiceCategoryId(enabledServices[0], liveCategories);
    }
    return liveCategories[0]?.id || '';
  });
  const [serviceId, setServiceId] = useState(
    initialService?.id || enabledServices[0]?.id || ''
  );
  const [designSizePreset, setDesignSizePreset] = useState(DESIGN_SIZE_PRESETS[0]);
  const [customSize, setCustomSize] = useState('');
  const [language, setLanguage] = useState<DesignLanguage>('Gujarati');
  const [designText, setDesignText] = useState('');
  const requirements = 'Details will be shared on WhatsApp';
  const [specialInstructions, setSpecialInstructions] = useState('');

  // File Uploads (Step 2 Payment Screenshot)
  const [razorpayServerReady, setRazorpayServerReady] = useState<boolean | null>(null);
  const [razorpayGatewayMode, setRazorpayGatewayMode] = useState<'live' | 'test' | 'unknown' | 'unconfigured'>('unconfigured');
  const razorpayEnabled = settings.razorpayEnabled !== false && razorpayServerReady !== false;
  const codEnabled = settings.codEnabled !== false;
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodOption>(
    settings.razorpayEnabled !== false ? 'Razorpay' : 'Scan & Pay QR'
  );
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentScreenshot, setPaymentScreenshot] = useState<SelectedFileItem | null>(null);
  const [paymentShotProgress, setPaymentShotProgress] = useState(0);
  const [paymentCompletedChecked, setPaymentCompletedChecked] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [promoCodeInput, setPromoCodeInput] = useState(() => sanitizePromoCode(initialPromoCode));
  const [appliedPromoCode, setAppliedPromoCode] = useState(() => sanitizePromoCode(initialPromoCode));
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);
  const [paymentFeedback, setPaymentFeedback] = useState<{
    status: 'success' | 'failed';
    title: string;
    message: string;
    paymentId?: string;
    orderId?: string;
  } | null>(null);


  // Validation & Submit
  const [errors, setErrors] = useState<OrderValidationErrors>({});
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const pendingOrderIdRef = useRef<string | null>(null);
  const submittedOrderIdsRef = useRef<Set<string>>(new Set());
  const sessionFolderRef = useRef<string>(
    `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
  );
  const paymentShotInputRef = useRef<HTMLInputElement | null>(null);
  const activePaymentUploadRef = useRef<Promise<string> | null>(null);

  const prevInitialIdRef = useRef<string | undefined>(initialService?.id);

  useEffect(() => {
    if (initialService?.id && initialService.id !== prevInitialIdRef.current) {
      prevInitialIdRef.current = initialService.id;
      const matchedCatId = resolveServiceCategoryId(initialService, liveCategories);
      setSelectedCategoryId(matchedCatId);
      setServiceId(initialService.id);
      return;
    }
    if (
      liveCategories.length > 0 &&
      (!selectedCategoryId || !liveCategories.some((c) => c.id === selectedCategoryId))
    ) {
      const fallbackCatId = enabledServices[0]
        ? resolveServiceCategoryId(enabledServices[0], liveCategories)
        : liveCategories[0].id;
      setSelectedCategoryId(fallbackCatId);
    }
    if (!serviceId && enabledServices[0]) {
      setServiceId(enabledServices[0].id);
    }
  }, [initialService, liveCategories, enabledServices, selectedCategoryId, serviceId]);


  const servicesInSelectedCategory = useMemo(
    () =>
      enabledServices.filter(
        (s) => resolveServiceCategoryId(s, liveCategories) === selectedCategoryId
      ),
    [enabledServices, liveCategories, selectedCategoryId]
  );

  const activeCategoryObj = useMemo(
    () => liveCategories.find((c) => c.id === selectedCategoryId) || null,
    [liveCategories, selectedCategoryId]
  );

  const handleCategorySelectionChange = (nextCategoryId: string) => {
    setSelectedCategoryId(nextCategoryId);
    const nextCatServices = enabledServices.filter(
      (s) => resolveServiceCategoryId(s, liveCategories) === nextCategoryId
    );
    setServiceId(nextCatServices[0]?.id || '');
    setErrors((prev) => ({ ...prev, serviceId: undefined }));
  };

  useEffect(() => {
    if (step !== 'payment') return;
    let active = true;
    fetch('/api/payments/razorpay/config')
      .then((res) => res.json())
      .then((data: { configured?: boolean; mode?: 'live' | 'test' | 'unknown' | 'unconfigured' }) => {
        if (active) {
          setRazorpayServerReady(Boolean(data.configured));
          setRazorpayGatewayMode(data.mode || (data.configured ? 'live' : 'unconfigured'));
        }
      })
      .catch(() => {
        if (active) {
          setRazorpayServerReady(false);
          setRazorpayGatewayMode('unconfigured');
        }
      });
    return () => {
      active = false;
    };
  }, [step]);

  useEffect(() => {
    if (!razorpayEnabled && paymentMethod === 'Razorpay') {
      setPaymentMethod('Scan & Pay QR');
    } else if (!codEnabled && paymentMethod === 'COD') {
      setPaymentMethod(razorpayEnabled ? 'Razorpay' : 'Scan & Pay QR');
    }
  }, [razorpayEnabled, codEnabled, paymentMethod]);

  const activeService = useMemo(() => {
    const exactMatch = servicesInSelectedCategory.find((s) => s.id === serviceId);
    if (exactMatch) return exactMatch;
    if (servicesInSelectedCategory[0]) return servicesInSelectedCategory[0];
    if (
      initialService &&
      resolveServiceCategoryId(initialService, liveCategories) === selectedCategoryId
    ) {
      return initialService;
    }
    return null;
  }, [
    servicesInSelectedCategory,
    serviceId,
    initialService,
    liveCategories,
    selectedCategoryId,
  ]);
  useEffect(() => {
    const clean = sanitizePromoCode(initialPromoCode);
    if (clean) {
      setPromoCodeInput(clean);
      setAppliedPromoCode(clean);
      setPromoFeedback(null);
    }
  }, [initialPromoCode]);

  const pricing = useMemo(
    () => calculateSelectiveServicePricing(activeService, settings),
    [activeService, settings]
  );
  const hasPrice = pricing.originalPrice > 0 || pricing.finalOfferPrice > 0;
  const isQuoteRequest = !hasPrice;
  const appliedPromoOffer = useMemo(
    () =>
      appliedPromoCode
        ? findActiveOfferByPromoCode(activePromoOffers, appliedPromoCode)
        : null,
    [activePromoOffers, appliedPromoCode]
  );
  const promoMath = useMemo(
    () =>
      hasPrice
        ? applyPromoOfferToPayable(pricing.finalOfferPrice, appliedPromoOffer)
        : { promoDiscount: 0, finalAmount: 0 },
    [hasPrice, pricing.finalOfferPrice, appliedPromoOffer]
  );
  const finalPayableAmount = hasPrice ? promoMath.finalAmount : 0;
  const totalDiscountAmount = hasPrice ? pricing.discountAmount + promoMath.promoDiscount : 0;
  const formatDisplayPrice = (amount: number): string =>
    Math.abs(amount - Math.round(amount)) >= 0.005
      ? formatPriceExactINR(amount)
      : formatPriceINR(amount);

  const handleApplyPromoCode = (rawInput = promoCodeInput) => {
    const clean = sanitizePromoCode(rawInput);
    if (!clean) {
      setAppliedPromoCode('');
      setPromoFeedback('Enter a promo code first.');
      return;
    }
    const found = findActiveOfferByPromoCode(activePromoOffers, clean);
    if (!found) {
      setAppliedPromoCode('');
      setPromoFeedback('Invalid or expired promo code.');
      return;
    }
    setPromoCodeInput(found.promoCode || clean);
    setAppliedPromoCode(found.promoCode || clean);
    setPromoFeedback(`Applied "${found.promoCode}" (${formatPromoDiscountBadge(found)})`);
  };

  const handleRemovePromoCode = () => {
    setPromoCodeInput('');
    setAppliedPromoCode('');
    setPromoFeedback(null);
  };

  const effectiveDesignSize =
    designSizePreset === 'Custom Size (Specify in Requirements)'
      ? customSize.trim() || 'Custom Size'
      : designSizePreset;

  const startPaymentScreenshotUpload = (itemId: string, file: File) => {
    setFileError(null);
    const uploadPromise = uploadCustomerOrderMedia({
      file,
      sessionId: sessionFolderRef.current,
      onProgress: (pct) => {
        setPaymentShotProgress(pct);
        setPaymentScreenshot((prev) =>
          prev && prev.id === itemId ? { ...prev, progress: pct, uploading: pct < 100 } : prev
        );
      },
    })
      .then((url) => {
        setPaymentShotProgress(100);
        setPaymentScreenshot((prev) =>
          prev && prev.id === itemId
            ? { ...prev, uploadedUrl: url, progress: 100, uploading: false, uploadError: undefined }
            : prev
        );
        return url;
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Screenshot upload failed.';
        setFileError(msg);
        setPaymentScreenshot((prev) =>
          prev && prev.id === itemId
            ? { ...prev, uploading: false, uploadError: msg }
            : prev
        );
        throw err;
      })
      .finally(() => {
        if (activePaymentUploadRef.current === uploadPromise) {
          activePaymentUploadRef.current = null;
        }
      });

    activePaymentUploadRef.current = uploadPromise;
  };

  const handleSelectPaymentScreenshot = (files: FileList | null) => {
    if (!files || !files[0]) return;
    const file = files[0];
    const err = validateFileSelection(file);
    if (err) {
      setFileError(err);
      return;
    }
    setFileError(null);
    if (paymentScreenshot?.previewUrl) URL.revokeObjectURL(paymentScreenshot.previewUrl);
    const itemId = `pay_${Date.now()}`;
    setPaymentScreenshot({
      id: itemId,
      file,
      previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : '',
      progress: 2,
      uploading: true,
    });
    setPaymentShotProgress(2);
    startPaymentScreenshotUpload(itemId, file);
  };

  const handleCopyUpi = async () => {
    if (!settings.upiId) return;
    try {
      await navigator.clipboard.writeText(settings.upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Clipboard blocked in sandbox
    }
  };

  const handleContinueToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const liveCategories = normalizeCategoryConfigList(settings.categories);
    const activeCat = liveCategories.find((c) => c.id === activeService?.categoryId);
    const isCatEnabled = activeCat ? activeCat.enabled !== false : true;
    const isSvcEnabled = activeService?.enabled !== false && activeService?.isActive !== false;
    if (!isCatEnabled || !isSvcEnabled) {
      setSubmitError('This service or category is currently disabled and not accepting orders.');
      return;
    }

    const validation = validateDesignDetailsInput({
      customerName,
      mobile,
      serviceId: activeService?.id || '',
      serviceName: activeService?.name || '',
      designSize: effectiveDesignSize,
      language,
      designText,
      requirements,
      specialInstructions,
    });

    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      return;
    }

    setMobile(formatIndianWhatsAppNumber(mobile));
    setErrors({});
    onProceedToPayment();
  };

  const finalizeAndSaveOrder = async (opts: {
    method: PaymentMethodOption;
    paymentRef: string;
    paymentShotUrl: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
  }) => {
    const latestService =
      enabledServices.find((s) => s.id === (activeService?.id || serviceId)) || activeService;
    const finalPricing = calculateSelectiveServicePricing(latestService, settings);
    const activePromo = appliedPromoCode
      ? findActiveOfferByPromoCode(activePromoOffers, appliedPromoCode)
      : null;
    const latestHasPrice = finalPricing.originalPrice > 0 || finalPricing.finalOfferPrice > 0;
    const finalPromoMath = latestHasPrice
      ? applyPromoOfferToPayable(finalPricing.finalOfferPrice, activePromo)
      : { promoDiscount: 0, finalAmount: 0 };
    const finalTotalDiscount = latestHasPrice
      ? finalPricing.discountAmount + finalPromoMath.promoDiscount
      : 0;
    const finalComputedPayable = latestHasPrice ? finalPromoMath.finalAmount : 0;
    const effectiveInstructions = [
      specialInstructions.trim(),
      activePromo?.promoCode
        ? `Promo Code: ${activePromo.promoCode}${
            finalPromoMath.promoDiscount > 0 ? ` (-₹${finalPromoMath.promoDiscount})` : ''
          }`
        : '',
    ]
      .filter(Boolean)
      .join(' | ')
      .slice(0, 1490);
    const serviceName = String(latestService?.name || '').trim();
    const resolvedCategoryId = latestService
      ? resolveServiceCategoryId(latestService, liveCategories)
      : selectedCategoryId;
    const resolvedCategoryName =
      liveCategories.find((c) => c.id === resolvedCategoryId)?.name ||
      latestService?.category ||
      activeCategoryObj?.name ||
      'Design Service';
    const stableOrderId = pendingOrderIdRef.current || generateOrderId();
    pendingOrderIdRef.current = stableOrderId;
    if (submittedOrderIdsRef.current.has(stableOrderId)) {
      return;
    }
    submittedOrderIdsRef.current.add(stableOrderId);

    const normalizedMobile = formatIndianWhatsAppNumber(mobile);
    const resolvedEditedLogoUrl = '';
    const orderQuantity = 1;

    let saved: Awaited<ReturnType<typeof submitCustomerOrder>>;
    try {
      saved = await submitCustomerOrder({
        orderId: stableOrderId,
        customerName,
        mobile: normalizedMobile,
        serviceId: latestService?.id || serviceId,
        serviceName,
        categoryId: resolvedCategoryId,
        serviceCategory: resolvedCategoryName,
        servicePrice: finalPricing.originalPrice,
        discountAmount: finalTotalDiscount,
        finalAmount: finalComputedPayable,
        quantity: orderQuantity,
        designSize: effectiveDesignSize,
        language,
        designText,
        requirements,
        specialInstructions: effectiveInstructions,
        referencePhotos: [],
        logoUrl: resolvedEditedLogoUrl,
        paymentMethod: opts.method,
        paymentReference: opts.paymentRef,
        paymentScreenshotUrl: opts.paymentShotUrl,
        razorpayOrderId: opts.razorpayOrderId,
        razorpayPaymentId: opts.razorpayPaymentId,
        razorpaySignature: opts.razorpaySignature,
      });
    } catch (err) {
      submittedOrderIdsRef.current.delete(stableOrderId);
      throw err;
    }

    const whatsappMessage = formatWhatsAppMessage({
      brandName: settings.brandName || 'Gurudev Studio',
      orderId: saved.orderId,
      customerName,
      mobile: normalizedMobile,
      serviceName,
      servicePrice: finalPricing.originalPrice,
      discountAmount: finalTotalDiscount,
      finalAmount: finalComputedPayable,
      paymentMethod: opts.method,
      paymentReference: opts.paymentRef,
      paymentStatus: saved.paymentStatus,
      designSize: effectiveDesignSize,
      language,
      requirements,
      designText,
      specialInstructions: effectiveInstructions,
    });

    const whatsappUrl = buildWhatsAppUrl(
      settings.whatsappNumber || '916353894486',
      whatsappMessage
    );

    if (saved.trackingKey) {
      saveAuthorizedTrackingKey(saved.trackingKey);
    }

    const summary: ConfirmedOrderSummary = {
      orderId: saved.orderId,
      trackingKey: saved.trackingKey,
      customerName: customerName.trim(),
      mobile: normalizedMobile,
      serviceName,
      categoryId: resolvedCategoryId,
      serviceCategory: resolvedCategoryName,
      quantity: orderQuantity,
      servicePrice: finalPricing.originalPrice,
      discountAmount: finalTotalDiscount,
      finalAmount: finalComputedPayable,
      paymentMethod: opts.method,
      paymentReference: opts.paymentRef,
      ...(opts.razorpayOrderId ? { razorpayOrderId: opts.razorpayOrderId } : {}),
      ...(opts.razorpayPaymentId ? { razorpayPaymentId: opts.razorpayPaymentId } : {}),
      paymentStatus: saved.paymentStatus,
      orderStatus: saved.orderStatus,
      orderDateLabel: new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      whatsappUrl,
    };

    pendingOrderIdRef.current = null;
    onOrderConfirmed(summary);
  };

  const handleRazorpayPayNow = async () => {
    if (isSubmitting) return;
    setSubmitError(null);
    setPaymentFeedback(null);

    const validation = validateOrderInput({
      customerName,
      mobile,
      serviceId: activeService?.id || '',
      serviceName: activeService?.name || '',
      designSize: effectiveDesignSize,
      language,
      designText,
      requirements,
      specialInstructions,
      paymentMethod: 'Razorpay',
    });

    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      onBackToOrderForm();
      return;
    }

    if (finalPayableAmount < 1) {
      const msg = 'Payable amount must be at least ₹1 for Razorpay checkout.';
      setSubmitError(msg);
      setPaymentFeedback({
        status: 'failed',
        title: 'Payment Failed',
        message: msg,
      });
      return;
    }

    setIsSubmitting(true);
    const loadId = startLoading('Opening Razorpay checkout...');
    let handedOffToModal = false;
    let paymentOutcomeSettled = false;

    const failPayment = (reason: string) => {
      paymentOutcomeSettled = true;
      setSubmitError(null);
      setPaymentFeedback({
        status: 'failed',
        title: 'Payment Failed',
        message: reason,
      });
      setIsSubmitting(false);
    };

    try {
      const stableOrderId = pendingOrderIdRef.current || generateOrderId();
      pendingOrderIdRef.current = stableOrderId;

      const createRes = await fetch('/api/payments/razorpay/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amountInInr: finalPayableAmount,
          receipt: stableOrderId,
          serviceId: activeService?.id || serviceId,
          serviceName: activeService?.name || 'Design Service',
          customerName: customerName.trim(),
          promoCode: appliedPromoOffer?.promoCode || '',
        }),
      });

      const createData = (await createRes.json()) as {
        razorpayOrderId?: string;
        amountInInr?: number;
        amountPaise?: number;
        currency?: string;
        keyId?: string;
        error?: string;
      };

      if (!createRes.ok || !createData.razorpayOrderId || !createData.keyId) {
        failPayment(
          createData.error ||
            'Razorpay checkout could not be started right now. Please retry or use Scan & Pay QR.'
        );
        return;
      }

      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !window.Razorpay) {
        failPayment(
          'Unable to load Razorpay Checkout script. Check your internet connection or pay via Scan & Pay QR.'
        );
        return;
      }

      const rzp = new window.Razorpay({
        key: createData.keyId,
        amount: createData.amountPaise,
        currency: createData.currency || 'INR',
        name: settings.razorpayMerchantName || settings.brandName || 'Gurudev Studio',
        description: activeService?.name || 'Graphic Design Service',
        order_id: createData.razorpayOrderId,
        prefill: {
          name: customerName.trim(),
          contact: mobile.replace(/\D/g, '').slice(-10),
        },
        theme: {
          color: '#4975B9',
        },
        modal: {
          ondismiss: () => {
            if (!paymentOutcomeSettled) {
              failPayment(
                'Payment was not completed before closing Razorpay Checkout. Your order has not been charged or confirmed.'
              );
            }
          },
        },
        handler: async (response: RazorpayCheckoutResponse) => {
          const verifyLoadId = startLoading('Verifying Razorpay payment...');
          try {
            const verifyRes = await fetch('/api/payments/razorpay/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                expectedAmountInInr: createData.amountInInr || finalPayableAmount,
                serviceId: activeService?.id || serviceId,
                promoCode: appliedPromoOffer?.promoCode || '',
              }),
            });

            const verifyJson = (await verifyRes.json()) as {
              verified?: boolean;
              paymentStatus?: string;
              razorpayOrderId?: string;
              razorpayPaymentId?: string;
              error?: string;
            };

            if (!verifyRes.ok || !verifyJson.verified) {
              failPayment(
                verifyJson.error ||
                  'Payment verification failed on the server. Your order was not marked paid.'
              );
              return;
            }

            paymentOutcomeSettled = true;
            setSubmitError(null);
            setPaymentFeedback({
              status: 'success',
              title: 'Payment Successful',
              message: `Payment of ${formatDisplayPrice(
                createData.amountInInr || finalPayableAmount
              )} verified securely with Razorpay.`,
              paymentId: verifyJson.razorpayPaymentId || response.razorpay_payment_id,
              orderId: verifyJson.razorpayOrderId || response.razorpay_order_id,
            });

            await finalizeAndSaveOrder({
              method: 'Razorpay',
              paymentRef: response.razorpay_payment_id,
              paymentShotUrl: '',
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
          } catch (err) {
            failPayment(
              err instanceof Error
                ? err.message
                : 'Payment verification succeeded, but saving the order encountered an issue. Please contact support with your Payment ID.'
            );
          } finally {
            stopLoading(verifyLoadId);
            setIsSubmitting(false);
          }
        },
      });

      rzp.on('payment.failed', (failure) => {
        failPayment(
          failure.error?.description ||
            'Razorpay payment did not complete. Please click Pay Now to retry or choose another payment method.'
        );
      });

      handedOffToModal = true;
      stopLoading(loadId);
      rzp.open();
    } catch {
      failPayment(
        'Unable to launch Razorpay payment gateway right now. Please retry or use Scan & Pay QR.'
      );
    } finally {
      if (!handedOffToModal) {
        stopLoading(loadId);
      }
    }
  };

  const handleManualPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setSubmitError(null);
    const serviceName = activeService?.name || '';
    const validation = validateOrderInput({
      customerName,
      mobile,
      serviceId: activeService?.id || '',
      serviceName,
      designSize: effectiveDesignSize,
      language,
      designText,
      requirements,
      specialInstructions,
      paymentMethod,
      paymentReference,
      paymentCompletedChecked,
    });

    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      await withLoading(async () => {
        let uploadedPaymentShotUrl = paymentScreenshot?.uploadedUrl || '';
        if (paymentScreenshot && !uploadedPaymentShotUrl) {
          if (activePaymentUploadRef.current) {
            uploadedPaymentShotUrl = await activePaymentUploadRef.current;
          } else {
            uploadedPaymentShotUrl = await uploadCustomerOrderMedia({
              file: paymentScreenshot.file,
              sessionId: sessionFolderRef.current,
              onProgress: (pct) => {
                setPaymentShotProgress(pct);
              },
            });
            setPaymentScreenshot((prev) =>
              prev ? { ...prev, uploadedUrl: uploadedPaymentShotUrl, progress: 100, uploading: false } : null
            );
          }
        }

        await finalizeAndSaveOrder({
          method: paymentMethod,
          paymentRef: paymentReference.trim(),
          paymentShotUrl: uploadedPaymentShotUrl,
        });
      }, 'Submitting order & payment...');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit order.';
      if (msg.includes('storage/unauthorized') || msg.includes('storage/')) {
        setSubmitError(
          'File upload failed. Please remove attachments and share them directly on WhatsApp.'
        );
      } else {
        setSubmitError(
          'Could not save your order right now. Please verify your internet connection and try again.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuoteRequestSubmit = async () => {
    if (isSubmitting) return;
    setSubmitError(null);
    const serviceName = activeService?.name || '';
    const validation = validateDesignDetailsInput({
      customerName,
      mobile,
      serviceId: activeService?.id || '',
      serviceName,
      designSize: effectiveDesignSize,
      language,
      designText,
      requirements,
      specialInstructions,
    });
    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      onBackToOrderForm();
      return;
    }

    setErrors({});
    setIsSubmitting(true);
    try {
      await withLoading(
        () =>
          finalizeAndSaveOrder({
            method: 'UPI Payment',
            paymentRef: 'QUOTE-REQUEST',
            paymentShotUrl: '',
          }),
        'Submitting quote request...'
      );
    } catch {
      setSubmitError(
        'Could not save your service request right now. Please verify your internet connection and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCodSubmit = async () => {
    if (isSubmitting || !codEnabled) return;
    setSubmitError(null);
    const serviceName = activeService?.name || '';
    const validation = validateOrderInput({
      customerName,
      mobile,
      serviceId: activeService?.id || '',
      serviceName,
      designSize: effectiveDesignSize,
      language,
      designText,
      requirements,
      specialInstructions,
      paymentMethod: 'COD',
    });

    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      onBackToOrderForm();
      return;
    }

    setErrors({});
    setIsSubmitting(true);
    try {
      await withLoading(
        () =>
          finalizeAndSaveOrder({
            method: 'COD',
            paymentRef: '',
            paymentShotUrl: '',
          }),
        'Confirming Cash on Delivery order...'
      );
    } catch {
      setSubmitError(
        'Could not save your COD order right now. Please verify your internet connection and try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const availablePaymentMethods = PAYMENT_METHOD_OPTIONS.filter((opt) => {
    if (opt === 'Razorpay') return razorpayEnabled;
    if (opt === 'COD') return codEnabled;
    return true;
  });

  return (
    <section
      aria-labelledby="order-payment-heading"
      className="max-w-5xl mx-auto px-4 sm:px-6 space-y-6"
    >
      {/* Two-Step Progress Header */}
      <div className="gd-card rounded-3xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-[#ACC0ED]">
        <div className="space-y-1">
          <button
            type="button"
            data-testid="order-step-back-btn"
            onClick={step === 'payment' ? onBackToOrderForm : onBackToServices}
            className="text-xs font-bold text-[#4975B9] hover:text-[#121B30] inline-flex items-center gap-1.5 cursor-pointer mb-1"
          >
            <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
            {step === 'payment' ? 'Edit Order Details' : 'Back to Categories'}
          </button>
          <h1
            id="order-payment-heading"
            className="font-display font-extrabold text-2xl sm:text-3xl text-[#000000]"
          >
            {step === 'order-form'
              ? 'Step 1: Order Details'
              : isQuoteRequest
                ? 'Step 2: Confirm Service Request'
                : 'Step 2: Payment Screen'}
          </h1>
          <p className="text-xs sm:text-sm text-[#000000]/75">
            {step === 'order-form'
              ? 'Fill in your requirements below. Photos & videos can be shared on WhatsApp after placing your order.'
              : isQuoteRequest
                ? codEnabled
                  ? 'Review your request summary and submit as a quote request or Cash on Delivery (COD).'
                  : 'Review your request summary and submit. No advance payment is required right now.'
                : codEnabled
                  ? 'Review your pricing summary and pay via Online Payment (Razorpay / UPI / QR) or Cash on Delivery (COD).'
                  : 'Review your pricing summary and pay securely with Razorpay or UPI QR.'}
          </p>
        </div>

        {activeService && (
          <div className="bg-[#ACC0ED]/30 border border-[#ACC0ED] rounded-2xl px-4 py-3 text-left sm:text-right shrink-0 flex items-center gap-3">
            <ServiceIcon service={activeService} size="sm" />
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-[#4975B9] font-bold">
                {activeCategoryObj?.name || activeService.category || 'Selected Service'}
              </p>
              <p className="font-display font-bold text-sm sm:text-base text-[#000000]">
                {activeService.name}
              </p>
              <div className="flex items-baseline sm:justify-end gap-2">
                {hasPrice ? (
                  <>
                    <span className="font-mono-tabular text-lg font-extrabold text-[#5B4CE6]">
                      {formatDisplayPrice(finalPayableAmount)}
                    </span>
                    {totalDiscountAmount > 0 && (
                      <>
                        <span className="text-xs text-[#64748B] line-through font-mono-tabular">
                          {formatDisplayPrice(pricing.originalPrice)}
                        </span>
                        {pricing.discountPercentage > 0 && (
                          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#E03131] text-white whitespace-nowrap shadow-[0_2px_6px_rgba(224,49,49,0.25)]">
                            -{pricing.discountPercentage}%
                          </span>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <span className="text-sm font-bold text-[#4975B9]">Quote on Request</span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {submitError && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-700 font-medium"
        >
          {submitError}
        </div>
      )}

      {/* STEP 1: ORDER DETAILS FORM */}
      {step === 'order-form' && (
        <form
          onSubmit={handleContinueToPayment}
          data-testid="order-details-form"
          className="rounded-3xl bg-white text-[#000000] p-5 sm:p-8 shadow-xl border border-[#ACC0ED] space-y-5"
          noValidate
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#ACC0ED] pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-11 h-11 rounded-2xl bg-[#ACC0ED]/35 border border-[#4975B9]/35 text-[#4975B9] flex items-center justify-center shrink-0 gd-icon-blink-glow">
                <ReceiptText className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="font-display font-bold text-lg sm:text-xl text-[#000000]">
                  Customer &amp; Design Form
                </h2>
                <p className="text-[11px] sm:text-xs text-[#000000]/65">
                  ગ્રાહક અને ડિઝાઇનની વિગતો · Live database pricing
                </p>
              </div>
            </div>
          </div>

          {/* Customer Name & WhatsApp Number (+91 Indian Mobile Validation) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 min-w-0">
              <label htmlFor="order-name" className="block text-xs sm:text-sm font-semibold text-[#000000]">
                Customer Name <span className="text-[#4975B9]">*</span>
              </label>
              <input
                id="order-name"
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Enter your name"
                className="w-full min-w-0 h-12 px-4 rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20 transition-all"
              />
              {errors.customerName && (
                <p className="text-xs text-rose-600 font-medium">{errors.customerName}</p>
              )}
            </div>

            <div className="space-y-1.5 min-w-0">
              <label htmlFor="order-mobile" className="block text-xs sm:text-sm font-semibold text-[#000000]">
                WhatsApp Number<span className="text-[#4975B9]">*</span>
              </label>
              <div className="relative">
                <input
                  id="order-mobile"
                  type="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="+91 Enter WhatsApp Number"
                  className="w-full min-w-0 h-12 pl-4 pr-14 rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20 transition-all"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg bg-[#ACC0ED]/45 border border-[#4975B9]/35 text-[11px] font-bold text-[#000000] pointer-events-none">
                  +91
                </span>
              </div>
              {errors.mobile && (
                <p className="text-xs text-rose-600 font-medium">{errors.mobile}</p>
              )}
            </div>
          </div>

          {/* Category Selection, Filtered Selected Service & Live Synchronized Price Breakdown */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
            <div className="sm:col-span-4 space-y-1.5 min-w-0">
              <label htmlFor="order-category" className="block text-xs sm:text-sm font-semibold text-[#000000]">
                Category <span className="text-[#4975B9]">*</span>
              </label>
              <select
                id="order-category"
                value={selectedCategoryId}
                onChange={(e) => handleCategorySelectionChange(e.target.value)}
                className="w-full min-w-0 h-12 px-4 rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20 transition-all"
              >
                {liveCategories.map((cat) => {
                  const catCount = enabledServices.filter(
                    (s) => resolveServiceCategoryId(s, liveCategories) === cat.id
                  ).length;
                  return (
                    <option key={cat.id} value={cat.id} className="bg-white text-[#000000]">
                      {cat.name} ({catCount})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="sm:col-span-5 space-y-1.5 min-w-0">
              <label htmlFor="order-service" className="block text-xs sm:text-sm font-semibold text-[#000000]">
                Selected Service <span className="text-[#4975B9]">*</span>
              </label>
              <select
                id="order-service"
                value={activeService?.id || ''}
                onChange={(e) => {
                  setServiceId(e.target.value);
                }}
                disabled={servicesInSelectedCategory.length === 0}
                className="w-full min-w-0 h-12 px-4 rounded-2xl bg-[#ACC0ED]/20 border border-[#ACC0ED] text-sm text-[#000000] focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20 transition-all disabled:opacity-60"
              >
                {servicesInSelectedCategory.length === 0 ? (
                  <option value="" className="bg-white text-slate-400">
                    No active services in this category
                  </option>
                ) : (
                  servicesInSelectedCategory.map((svc) => {
                    const svcPricing = calculateSelectiveServicePricing(svc, settings);
                    const svcHasPrice =
                      svcPricing.originalPrice > 0 || svcPricing.finalOfferPrice > 0;
                    const optionLabel = !svcHasPrice
                      ? `${svc.name} (Quote on Request)`
                      : svcPricing.discountAmount > 0
                        ? `${svc.name} — ${formatPriceINR(svcPricing.finalOfferPrice)} (MRP ${formatPriceINR(svcPricing.originalPrice)} · ${svcPricing.discountPercentage}% OFF)`
                        : `${svc.name} (${formatPriceINR(svcPricing.finalOfferPrice)})`;
                    return (
                      <option key={svc.id} value={svc.id} className="bg-white text-[#000000]">
                        {optionLabel}
                      </option>
                    );
                  })
                )}
              </select>
              {errors.serviceId && (
                <p className="text-xs text-rose-600 font-medium">{errors.serviceId}</p>
              )}
            </div>

            <div className="sm:col-span-3 space-y-1.5 min-w-0">
              <label htmlFor="order-service-price" className="block text-xs sm:text-sm font-semibold text-[#000000]">
                {hasPrice ? 'Final Payable Price' : 'Pricing'}
              </label>
              <input
                id="order-service-price"
                type="text"
                readOnly
                value={hasPrice ? formatDisplayPrice(finalPayableAmount) : 'Quote on Request'}
                className="w-full min-w-0 h-12 px-4 rounded-2xl bg-[#ACC0ED]/35 border border-[#4975B9]/50 text-base font-mono-tabular font-extrabold text-[#000000]"
              />
            </div>
          </div>

          {/* Synchronized Live Price Card + Optional Promo Code */}
          <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-2.5 text-xs sm:text-sm">
            <div className="flex items-center justify-between gap-2 text-[#000000]/70">
              <span>Selected Category</span>
              <span className="font-semibold text-[#000000] text-right">
                {activeCategoryObj?.name || activeService?.category || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[#000000]/70">
              <span>Selected Service Name</span>
              <span className="font-semibold text-[#000000] text-right">
                {activeService?.name || '—'}
              </span>
            </div>
            {hasPrice ? (
              <>
                <div className="flex items-center justify-between gap-2 text-[#000000]/70">
                  <span>Service Price</span>
                  <span
                    className={`font-mono-tabular font-semibold ${
                      totalDiscountAmount > 0 ? 'line-through text-[#000000]/45' : 'text-[#000000]'
                    }`}
                  >
                    {formatDisplayPrice(pricing.originalPrice)}
                  </span>
                </div>
                {pricing.discountAmount > 0 && (
                  <div className="flex items-center justify-between gap-2 text-[#000000] font-semibold">
                    <span className="inline-flex items-center gap-1.5 flex-wrap">
                      <span>Service Discount</span>
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[#E03131] text-white">
                        -{pricing.discountPercentage}%
                      </span>
                    </span>
                    <span className="font-mono-tabular font-bold px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#E03131]">
                      -{formatDisplayPrice(pricing.discountAmount)}
                    </span>
                  </div>
                )}
                {appliedPromoOffer && promoMath.promoDiscount > 0 && (
                  <div className="flex items-center justify-between gap-2 text-[#121B30] font-semibold">
                    <span>Promo Code ({appliedPromoOffer.promoCode})</span>
                    <span className="font-mono-tabular font-bold px-2 py-0.5 rounded-lg bg-[#2563EB]/15 border border-[#2563EB]/40 text-[#1D4ED8]">
                      -{formatDisplayPrice(promoMath.promoDiscount)}
                    </span>
                  </div>
                )}

                {activePromoOffers.length > 0 && (
                  <div className="pt-2 border-t border-[#ACC0ED]/70 space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={promoCodeInput}
                        onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                        placeholder="Have a Promo Code? Enter here"
                        aria-label="Promo code"
                        className="flex-1 h-9 px-3 rounded-xl bg-white border border-[#ACC0ED] text-xs font-mono-tabular font-bold uppercase text-[#121B30] focus:outline-none focus:border-[#4975B9]"
                      />
                      {appliedPromoOffer ? (
                        <button
                          type="button"
                          onClick={handleRemovePromoCode}
                          className="h-9 px-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer"
                        >
                          Remove
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleApplyPromoCode()}
                          className="h-9 px-3.5 rounded-xl bg-[#121B30] hover:bg-[#2563EB] text-white text-xs font-bold cursor-pointer transition-colors"
                        >
                          Apply
                        </button>
                      )}
                    </div>
                    {promoFeedback && (
                      <p className="text-[11px] font-bold text-[#1D4ED8]">{promoFeedback}</p>
                    )}
                    {!appliedPromoOffer && (
                      <div className="flex flex-wrap gap-1.5">
                        {activePromoOffers
                          .filter((o) => Boolean(o.promoCode))
                          .slice(0, 4)
                          .map((offer) => (
                            <button
                              key={offer.id}
                              type="button"
                              onClick={() => handleApplyPromoCode(offer.promoCode)}
                              className="px-2 py-0.5 rounded-lg bg-white border border-[#4975B9]/35 text-[10px] font-mono-tabular font-extrabold text-[#121B30] hover:bg-[#4975B9] hover:text-white cursor-pointer transition-colors"
                            >
                              {offer.promoCode} ({formatPromoDiscountBadge(offer)})
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-2 border-t border-[#ACC0ED] flex items-center justify-between">
                  <span className="font-bold text-[#000000]">Final Payable Price</span>
                  <span
                    data-testid="step1-final-payable"
                    className="font-mono-tabular text-lg font-extrabold text-[#5B4CE6]"
                  >
                    {formatDisplayPrice(finalPayableAmount)}
                  </span>
                </div>
              </>
            ) : (
              <div className="pt-2 border-t border-[#ACC0ED] flex items-center justify-between">
                <span className="font-bold text-[#000000]">Estimated Pricing</span>
                <span
                  data-testid="step1-final-payable"
                  className="text-sm sm:text-base font-extrabold text-[#4975B9]"
                >
                  Quote on Request (No Advance Needed)
                </span>
              </div>
            )}
          </div>

          {/* Gujarati Photo / Video WhatsApp Instructions */}
          <div
            data-testid="whatsapp-photo-instructions"
            className="rounded-2xl bg-[#ACC0ED]/25 border border-[#41D181] p-4 flex items-center gap-3.5 text-[#000000]"
          >
            <div className="w-12 h-12 rounded-xl bg-[#41D181] text-[#000000] flex items-center justify-center shrink-0 shadow-xs gd-icon-blink-glow-green">
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6" aria-hidden="true">
                <path d="M12.04 2a9.9 9.9 0 0 0-8.49 15l-1.35 4.93 5.05-1.32A9.9 9.9 0 1 0 12.04 2m5.78 13.97c-.24.68-1.41 1.3-1.95 1.38-.52.08-1.18.11-1.9-.12-.44-.14-1-.33-1.72-.64-3.03-1.31-5-4.38-5.15-4.58-.15-.2-1.23-1.64-1.23-3.13s.78-2.22 1.06-2.52c.28-.3.6-.38.8-.38h.58c.18 0 .44-.07.68.52.25.61.86 2.1.94 2.25.07.15.12.33.02.53-.1.2-.15.33-.3.51-.15.18-.32.4-.45.54-.15.15-.31.32-.13.62.18.3.8 1.31 1.71 2.13 1.18 1.05 2.17 1.38 2.47 1.53.3.15.48.13.66-.08.18-.2.76-.88.96-1.18.2-.3.4-.25.68-.15.28.1 1.77.83 2.07.98.3.15.5.23.58.36.07.13.07.75-.17 1.43Z" />
              </svg>
            </div>
            <div className="space-y-0.5 min-w-0">
              <p className="text-sm font-bold text-[#000000] leading-snug">
                ઓર્ડર કર્યા પછી ફોટા કે વિડિયો WhatsApp માં પણ મોકલી શકાશે.
              </p>
              <p className="text-xs text-[#000000]/75">
                Share your photos and videos directly on WhatsApp after placing your order.
              </p>
            </div>
          </div>

          <div className="pt-3 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-[#ACC0ED]">
            <p className="text-xs sm:text-sm text-[#000000]/75">
              {hasPrice ? (
                <>
                  Final Payable:{' '}
                  <strong className="font-mono-tabular text-[#5B4CE6] text-base font-extrabold">
                    {formatDisplayPrice(finalPayableAmount)}
                  </strong>
                  {totalDiscountAmount > 0 && (
                    <span className="ml-2 px-2 py-0.5 rounded-full bg-[#FEE2E2] text-[#E03131] text-xs font-bold">
                      Save {formatDisplayPrice(totalDiscountAmount)}
                    </span>
                  )}
                </>
              ) : (
                <>
                  Pricing:{' '}
                  <strong className="text-[#4975B9] text-sm sm:text-base font-extrabold">
                    Quote on Request
                  </strong>
                </>
              )}
            </p>
            <button
              type="submit"
              data-testid="place-order-submit-btn"
              className="gd-glow-btn-royal w-full sm:w-auto min-h-[50px] px-8 py-3 rounded-2xl text-white font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{hasPrice ? 'Place Order' : 'Continue'}</span>
              <ArrowRight className="w-5 h-5 gd-svg-blink-glow" aria-hidden="true" />
            </button>
          </div>
        </form>
      )}

      {/* STEP 2: PAYMENT SCREEN */}
      {step === 'payment' && (
        <div className="max-w-2xl mx-auto bg-white border border-[#ACC0ED] rounded-3xl p-5 sm:p-8 space-y-6 shadow-[0_4px_20px_rgba(18,27,48,0.08)]">
            {isQuoteRequest ? (
              <div className="space-y-5">
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5 border-b border-[#ACC0ED] pb-3">
                    <ShieldCheck className="w-6 h-6 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
                    <h2 className="font-display font-bold text-lg sm:text-xl text-[#000000]">
                      Request Service Quote (No Advance Payment)
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-[#000000]/75 leading-relaxed">
                    Our studio will review your service requirements and send you the custom pricing directly on WhatsApp. Submit your request now and share your sample clips on WhatsApp!
                  </p>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleQuoteRequestSubmit}
                    data-testid="submit-quote-request-btn"
                    className="gd-glow-btn-royal w-full min-h-[52px] px-6 py-3 rounded-2xl font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isSubmitting ? (
                      <>
                        <BouncingDots size="sm" variant="white" />
                        <span>Submitting Request...</span>
                      </>
                    ) : (
                      <span>Submit Service Request</span>
                    )}
                  </button>
                </div>

                {codEnabled && (
                  <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Banknote className="w-5 h-5 text-[#4975B9]" aria-hidden="true" />
                        <h3 className="font-display font-bold text-base text-[#000000]">
                          Or Place with Cash on Delivery (COD)
                        </h3>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#41D181]/25 border border-[#41D181] text-[11px] font-bold text-[#000000]">
                        Confirmed Immediately
                      </span>
                    </div>
                    <p className="text-xs text-[#000000]/75 leading-relaxed">
                      Confirm your booking immediately with <strong className="text-[#000000]">Payment Method: COD</strong> and <strong className="text-[#000000]">Payment Status: Pending</strong> — pay the finalized amount upon delivery.
                    </p>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleCodSubmit}
                      data-testid="cod-place-order-btn"
                      className="w-full min-h-[48px] px-5 py-2.5 rounded-2xl bg-[#121B30] hover:bg-[#4975B9] text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                    >
                      <Banknote className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>Place Order (Cash on Delivery)</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
            {/* INR Order Amount Summary on Payment Screen */}
            <div
              data-testid="payment-inr-summary"
              className="rounded-2xl bg-[#F4F8FF] border border-[#ACC0ED] p-4 space-y-2 text-xs sm:text-sm"
            >
              <div className="flex items-center justify-between gap-2 text-[#000000]/75">
                <span>Service Price ({activeService?.name || 'Service'})</span>
                <span
                  className={`font-mono-tabular font-semibold ${
                    totalDiscountAmount > 0 ? 'line-through text-slate-400' : 'text-[#000000]'
                  }`}
                >
                  {formatDisplayPrice(pricing.originalPrice)}
                </span>
              </div>
              {pricing.discountAmount > 0 && (
                <div className="flex items-center justify-between gap-2 text-[#E03131] font-semibold">
                  <span>Service Discount (-{pricing.discountPercentage}%)</span>
                  <span className="font-mono-tabular">-{formatDisplayPrice(pricing.discountAmount)}</span>
                </div>
              )}
              {appliedPromoOffer && promoMath.promoDiscount > 0 && (
                <div className="flex items-center justify-between gap-2 text-[#1D4ED8] font-semibold">
                  <span>Promo Code ({appliedPromoOffer.promoCode})</span>
                  <span className="font-mono-tabular">-{formatDisplayPrice(promoMath.promoDiscount)}</span>
                </div>
              )}
              <div className="pt-2 border-t border-[#ACC0ED] flex items-center justify-between gap-2">
                <span className="font-extrabold text-[#121B30]">Total Payable Amount (INR)</span>
                <span
                  data-testid="step2-final-payable"
                  className="font-mono-tabular text-lg font-extrabold text-[#5B4CE6]"
                >
                  {formatDisplayPrice(finalPayableAmount)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 border-b border-[#ACC0ED] pb-3">
              <CreditCard className="w-6 h-6 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
              <h2 className="font-display font-bold text-lg sm:text-xl text-[#000000]">
                Choose Payment Method
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {availablePaymentMethods.map((option) => {
                const active = paymentMethod === option;
                const optionLabel = option === 'COD' ? 'Cash on Delivery (COD)' : option;
                return (
                  <button
                    key={option}
                    type="button"
                    data-testid={`payment-option-${option.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                    onClick={() => {
                      setPaymentMethod(option);
                      setSubmitError(null);
                      setPaymentFeedback(null);
                    }}
                    className={`min-h-[46px] px-3 py-2 rounded-2xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95 ${
                      active
                        ? 'bg-[#4975B9] text-white font-bold shadow-[0_4px_14px_rgba(73,117,185,0.3)]'
                        : 'bg-[#ACC0ED]/25 text-[#000000] border border-[#ACC0ED] hover:border-[#4975B9]'
                    }`}
                  >
                    {option === 'Razorpay' ? (
                      <ShieldCheck className="w-5 h-5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                    ) : option === 'Scan & Pay QR' ? (
                      <QrCode className="w-5 h-5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                    ) : option === 'COD' ? (
                      <Banknote className="w-5 h-5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                    ) : (
                      <Smartphone className="w-5 h-5 shrink-0 gd-svg-blink-glow" aria-hidden="true" />
                    )}
                    <span>{optionLabel}</span>
                  </button>
                );
              })}
            </div>

            {/* OPTION 1: REAL RAZORPAY CHECKOUT */}
            {paymentMethod === 'Razorpay' && (
              <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-5 space-y-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-base sm:text-lg text-[#000000]">
                      Instant Razorpay Online Payment
                    </h3>
                    <div className="flex items-center gap-2">
                      {razorpayGatewayMode === 'live' && (
                        <span className="px-2 py-0.5 rounded-md bg-[#41D181]/25 border border-[#2EBB6C] text-[10px] font-extrabold text-[#0F5132] uppercase tracking-wider">
                          Live Gateway
                        </span>
                      )}
                      <span className="text-[11px] font-bold text-[#4975B9]">
                        UPI · Cards · NetBanking
                      </span>
                    </div>
                  </div>
                  <p className="text-xs sm:text-sm text-[#000000]/75 leading-relaxed">
                    Pay <strong className="text-[#000000] font-mono-tabular">{formatDisplayPrice(finalPayableAmount)}</strong> (INR) securely via Razorpay. Your order is marked paid only after server-side signature verification.
                  </p>
                </div>

                {razorpayServerReady === false && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Razorpay gateway keys are not active on this server yet. Please switch to{' '}
                      <strong className="text-[#000000]">Scan &amp; Pay QR</strong>,{' '}
                      <strong className="text-[#000000]">UPI Payment</strong>, or{' '}
                      <strong className="text-[#000000]">Cash on Delivery (COD)</strong> to complete your order right now.
                    </span>
                  </div>
                )}

                {paymentFeedback && (
                  <div
                    role={paymentFeedback.status === 'failed' ? 'alert' : 'status'}
                    aria-live="polite"
                    data-testid="razorpay-payment-status-banner"
                    className={`rounded-2xl border p-4 space-y-2 ${
                      paymentFeedback.status === 'success'
                        ? 'bg-[#E8F8EF] border-[#41D181] text-[#0F5132]'
                        : 'bg-rose-50 border-rose-300 text-rose-800'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {paymentFeedback.status === 'success' ? (
                        <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-display font-extrabold text-sm">
                          {paymentFeedback.title}
                        </p>
                        <p className="text-xs leading-relaxed">
                          {paymentFeedback.message}
                        </p>
                        {paymentFeedback.paymentId && (
                          <p className="font-mono-tabular text-[11px] font-bold">
                            Payment ID: {paymentFeedback.paymentId}
                          </p>
                        )}
                      </div>
                    </div>
                    {paymentFeedback.status === 'failed' && !isSubmitting && (
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={handleRazorpayPayNow}
                          data-testid="razorpay-retry-btn"
                          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Retry Payment</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleRazorpayPayNow}
                  data-testid="razorpay-pay-now-btn"
                  className="gd-glow-btn-royal w-full min-h-[52px] px-6 py-3 rounded-2xl font-extrabold text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <BouncingDots size="sm" variant="white" />
                      <span>Verifying Razorpay Payment...</span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-6 h-6 gd-svg-blink-glow" aria-hidden="true" />
                      <span>Pay Now — {formatDisplayPrice(finalPayableAmount)}</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* OPTION 4: CASH ON DELIVERY (COD) */}
            {paymentMethod === 'COD' && codEnabled && (
              <div
                data-testid="cod-payment-panel"
                className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-5 space-y-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-base sm:text-lg text-[#000000] flex items-center gap-2">
                      <Banknote className="w-5 h-5 text-[#4975B9]" aria-hidden="true" />
                      <span>Cash on Delivery (COD)</span>
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#41D181]/25 border border-[#41D181] text-[11px] font-bold text-[#000000]">
                      No Advance Payment Required
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#000000]/75 leading-relaxed">
                    Place your order now without paying online. Pay{' '}
                    <strong className="font-mono-tabular text-[#000000]">
                      {formatDisplayPrice(finalPayableAmount)}
                    </strong>{' '}
                    upon delivery once your service is ready.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-white border border-[#ACC0ED] rounded-xl p-3.5 text-xs">
                  <div>
                    <p className="text-[#000000]/60 font-semibold">Payment Method</p>
                    <p className="font-bold text-[#000000]">COD</p>
                  </div>
                  <div>
                    <p className="text-[#000000]/60 font-semibold">Payment Status</p>
                    <p className="font-bold text-[#4975B9]">Pending</p>
                  </div>
                  <div>
                    <p className="text-[#000000]/60 font-semibold">Order Status</p>
                    <p className="font-bold text-[#000000]">Confirmed</p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleCodSubmit}
                  data-testid="cod-place-order-btn"
                  className="gd-glow-btn-royal w-full min-h-[52px] px-6 py-3 rounded-2xl font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <BouncingDots size="sm" variant="white" />
                      <span>Confirming COD Order...</span>
                    </>
                  ) : (
                    <>
                      <Banknote className="w-6 h-6 gd-svg-blink-glow" aria-hidden="true" />
                      <span>Place Order (Cash on Delivery) — {formatDisplayPrice(finalPayableAmount)}</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* OPTION 2 & 3: SCAN & PAY QR / UPI PAYMENT */}
            {(paymentMethod === 'Scan & Pay QR' || paymentMethod === 'UPI Payment') && (
              <form onSubmit={handleManualPaymentSubmit} className="space-y-4" noValidate>
                <div className="rounded-2xl bg-[#ACC0ED]/25 border border-[#ACC0ED] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 bg-white border border-[#ACC0ED] rounded-xl px-3.5 py-2.5 shadow-sm">
                    <span className="text-xs font-bold text-[#000000]">
                      Payable Amount ({paymentMethod})
                    </span>
                    <span
                      data-testid="manual-payment-amount"
                      className="font-mono-tabular text-lg font-extrabold text-[#4975B9]"
                    >
                      {formatDisplayPrice(finalPayableAmount)}
                    </span>
                  </div>

                  {settings.upiId && (
                    <div className="flex items-center justify-between gap-2 bg-white border border-[#ACC0ED] rounded-xl px-3 py-2.5 shadow-sm">
                      <div className="min-w-0">
                        <p className="text-[11px] text-[#000000]/65">Official Studio UPI ID</p>
                        <p className="font-mono-tabular text-sm font-bold text-[#000000] truncate">
                          {settings.upiId}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyUpi}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#ACC0ED]/35 border border-[#4975B9]/35 text-xs font-bold text-[#000000] hover:bg-[#4975B9] hover:text-white inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                      >
                        {copiedUpi ? (
                          <>
                            <Check className="w-[18px] h-[18px] text-[#41D181]" aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-[18px] h-[18px]" aria-hidden="true" />
                            Copy UPI
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {paymentMethod === 'Scan & Pay QR' && (() => {
                    const resolvedQr = resolveAssetUrl(settings.paymentQrUrl);
                    return (
                    <div className="flex flex-col items-center text-center gap-2.5 pt-1">
                      {resolvedQr ? (
                        <div className="w-48 h-48 rounded-2xl bg-white p-1.5 border-2 border-[#4975B9] shadow-sm flex items-center justify-center overflow-hidden">
                          <SafeImage
                            src={resolvedQr}
                            alt="Official Studio Payment QR Code"
                            fallbackLabel="Official Studio QR Code"
                            className="w-full h-full object-contain rounded-xl"
                          />
                        </div>
                      ) : (
                        <div className="w-full rounded-xl bg-[#ACC0ED]/20 border border-[#ACC0ED] p-3 text-xs font-semibold text-[#121B30]">
                          QR code is currently unavailable. Please pay using the UPI ID shown above or choose Razorpay / UPI Payment.
                        </div>
                      )}
                      <p className="text-xs text-[#000000]/75">
                        {resolvedQr ? 'Scan QR & pay ' : 'Pay '}
                        <strong className="text-[#000000] font-mono-tabular">
                          {formatDisplayPrice(finalPayableAmount)}
                        </strong>{' '}
                        using GPay, PhonePe, Paytm, or any UPI app.
                      </p>
                    </div>
                    );
                  })()}

                  {paymentMethod === 'UPI Payment' && (
                    <p className="text-xs text-[#000000]/75 leading-relaxed">
                      Send{' '}
                      <strong className="text-[#000000]">{formatDisplayPrice(finalPayableAmount)}</strong>{' '}
                      to{' '}
                      <strong className="font-mono-tabular text-[#000000]">
                        {settings.upiId || 'gurudevdesigns@upi'}
                      </strong>{' '}
                      via your preferred UPI app, then enter the 12-digit UTR / Reference number below.
                    </p>
                  )}
                </div>

                {/* Payment Reference / UTR Number */}
                <div className="space-y-1.5">
                  <label htmlFor="payment-reference" className="block text-xs sm:text-sm font-bold text-[#000000]">
                    Payment Reference / UTR Number <span className="text-[#4975B9]">*</span>
                  </label>
                  <input
                    id="payment-reference"
                    type="text"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="e.g. 432910884712 or UPI Transaction ID"
                    className="w-full h-11 px-3.5 rounded-2xl bg-white border border-[#ACC0ED] text-sm font-mono-tabular text-[#000000] placeholder:text-[#000000]/45 focus:outline-none focus:border-[#4975B9] focus:ring-2 focus:ring-[#4975B9]/20 shadow-sm"
                  />
                  {errors.paymentReference && (
                    <p className="text-xs text-red-500 font-medium">{errors.paymentReference}</p>
                  )}
                </div>

                {/* Upload Payment Screenshot */}
                <div className="space-y-2 bg-[#ACC0ED]/25 border border-[#ACC0ED] rounded-2xl p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-[#000000]">
                      Upload Payment Screenshot
                    </span>
                    <span className="text-[11px] text-[#000000]/65">Image / PDF</span>
                  </div>

                  <input
                    ref={paymentShotInputRef}
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={(e) => {
                      handleSelectPaymentScreenshot(e.target.files);
                      e.target.value = '';
                    }}
                    className="sr-only"
                  />

                  <button
                    type="button"
                    onClick={() => paymentShotInputRef.current?.click()}
                    className="gd-glow-btn-blue w-full min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-5 h-5 text-[#4975B9] gd-svg-blink-glow" aria-hidden="true" />
                    {paymentScreenshot ? 'Replace Payment Screenshot' : 'Upload Payment Screenshot'}
                  </button>

                  {fileError && (
                    <p role="alert" className="text-[11px] text-red-500 font-semibold">
                      {fileError}
                    </p>
                  )}

                  {paymentScreenshot && (
                    <div className="flex items-center gap-2.5 bg-white border border-[#ACC0ED] rounded-xl p-2 mt-1 shadow-sm">
                      {resolveAssetUrl(paymentScreenshot.previewUrl) ? (
                        <img
                          src={resolveAssetUrl(paymentScreenshot.previewUrl)}
                          alt={paymentScreenshot.file.name}
                          className="w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-[#ACC0ED]/40 flex items-center justify-center text-[10px] font-bold text-[#4975B9] shrink-0">
                          PDF
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs text-[#000000] font-medium truncate">{paymentScreenshot.file.name}</p>
                          <span className="text-[10px] font-mono-tabular font-bold text-[#4975B9] shrink-0">
                            {paymentScreenshot.uploadedUrl
                              ? '100% Uploaded'
                              : paymentScreenshot.uploadError
                                ? 'Failed'
                                : `${paymentShotProgress}%`}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-[#ACC0ED]/40 rounded-full mt-1 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-150 ${
                              paymentScreenshot.uploadError ? 'bg-red-500' : 'bg-[#4975B9]'
                            }`}
                            style={{ width: `${Math.max(4, paymentShotProgress)}%` }}
                          />
                        </div>
                      </div>
                      {paymentScreenshot.uploadError && (
                        <button
                          type="button"
                          onClick={() => startPaymentScreenshotUpload(paymentScreenshot.id, paymentScreenshot.file)}
                          className="text-[11px] font-bold text-red-500 hover:underline px-1.5 cursor-pointer shrink-0"
                        >
                          Retry
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (paymentScreenshot.previewUrl) {
                            URL.revokeObjectURL(paymentScreenshot.previewUrl);
                          }
                          activePaymentUploadRef.current = null;
                          setPaymentScreenshot(null);
                          setPaymentShotProgress(0);
                          setFileError(null);
                        }}
                        aria-label="Remove payment screenshot"
                        className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-[18px] h-[18px]" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Required Payment Confirmation Checkbox */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="payment-completed-checkbox"
                    className="flex items-start gap-3 p-3.5 rounded-2xl bg-white border border-[#ACC0ED] cursor-pointer hover:border-[#4975B9] shadow-sm"
                  >
                    <input
                      id="payment-completed-checkbox"
                      type="checkbox"
                      checked={paymentCompletedChecked}
                      onChange={(e) => setPaymentCompletedChecked(e.target.checked)}
                      className="w-5 h-5 mt-0.5 accent-[#4975B9] shrink-0 cursor-pointer"
                    />
                    <span className="text-xs sm:text-sm font-bold text-[#000000] leading-snug">
                      I have completed the payment.
                    </span>
                  </label>
                  {errors.paymentCompletedChecked && (
                    <p className="text-xs text-red-500 font-medium">{errors.paymentCompletedChecked}</p>
                  )}
                </div>

                {/* Explicit Pending Verification Notice */}
                <div className="rounded-2xl bg-[#ACC0ED]/30 border border-[#ACC0ED] p-3 flex items-start gap-2.5 text-xs text-[#000000]">
                  <ShieldAlert className="w-5 h-5 text-[#4975B9] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Manual UPI/QR payments are saved as{' '}
                    <strong className="text-[#000000]">PAYMENT VERIFICATION PENDING</strong> until
                    verified by our studio team.
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="gd-glow-btn-royal w-full min-h-[50px] px-6 py-3 rounded-2xl font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <>
                      <BouncingDots size="sm" variant="white" />
                      <span>Submitting Order...</span>
                    </>
                  ) : (
                    <span>Submit Order &amp; Verify Payment</span>
                  )}
                </button>
              </form>
            )}
              </>
            )}
        </div>
      )}
    </section>
  );
};
