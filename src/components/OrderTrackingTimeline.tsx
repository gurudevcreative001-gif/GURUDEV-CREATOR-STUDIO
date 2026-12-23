import React from 'react';
import { Check, Clock, MessageSquareText, ShieldAlert } from 'lucide-react';
import type { OrderStatus, OrderTrackingHistoryEntry, OrderTrackingStage } from '../types/design';
import { buildTimelineSteps } from '../utils/orderTrackingTimeline';

interface OrderTrackingTimelineProps {
  order: {
    status: OrderStatus | string;
    trackingStage?: OrderTrackingStage;
    trackingHistory?: OrderTrackingHistoryEntry[];
    deliveryStatus?: string;
    createdAt?: unknown;
    updatedAt?: unknown;
  };
  compact?: boolean;
}

export function formatTimelineDateTime(isoOrRaw: string): string {
  if (!isoOrRaw) return '';
  const parsed = Date.parse(isoOrRaw);
  if (Number.isNaN(parsed)) return isoOrRaw;
  return new Date(parsed).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const OrderTrackingTimeline: React.FC<OrderTrackingTimelineProps> = ({
  order,
  compact = false,
}) => {
  const timeline = buildTimelineSteps(order);

  if (timeline.isCancelled) {
    const cancelEntry = [...timeline.fullHistory].reverse().find((h) => h.status === 'Cancelled');
    return (
      <div
        data-testid="order-tracking-timeline-cancelled"
        className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-3 text-rose-800"
      >
        <div className="w-9 h-9 rounded-full bg-rose-100 border border-rose-300 flex items-center justify-center shrink-0">
          <ShieldAlert className="w-5 h-5 text-rose-600" aria-hidden="true" />
        </div>
        <div className="space-y-1 min-w-0">
          <p className="font-display font-extrabold text-sm">
            ઓર્ડર રદ થયો છે (Order Cancelled)
          </p>
          <p className="text-xs leading-relaxed">
            {cancelEntry?.message ||
              'This order was cancelled. Please contact WhatsApp support if you need help.'}
          </p>
          {cancelEntry?.timestamp && (
            <p className="text-[11px] font-semibold text-rose-700/80 font-mono-tabular">
              {formatTimelineDateTime(cancelEntry.timestamp)}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="order-tracking-timeline"
      className="rounded-2xl bg-gradient-to-b from-[#F4F8FF] to-white border border-[#ACC0ED]/80 p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#ACC0ED]/50">
        <div className="space-y-0.5">
          <h3 className="font-display font-extrabold text-sm sm:text-base text-[#121B30]">
            Live Order Tracking Timeline
          </h3>
          <p className="text-[11px] text-[#121B30]/65 font-medium">
            Admin દ્વારા અપડેટ કરતાં અહીં તરત જ દેખાશે
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-[#41D181]/20 border border-[#2EBB6C]/50 text-[#0F5132] text-[11px] font-extrabold font-mono-tabular">
          {timeline.progressPercent}% Complete
        </span>
      </div>

      <ol className="relative space-y-0" aria-label="Order progress timeline">
        {timeline.steps.map((step, index) => {
          const isLast = index === timeline.steps.length - 1;
          const nextStepCompleted = !isLast && timeline.steps[index + 1].completed;
          const lineFilled = step.completed && nextStepCompleted;
          const formattedTime = formatTimelineDateTime(step.timestamp);
          const extraEntries =
            step.historyEntries.length > 1
              ? step.historyEntries.slice(0, -1).reverse()
              : [];

          return (
            <li
              key={step.stage}
              data-testid={`timeline-step-${step.stage}`}
              data-state={step.active ? 'active' : step.completed ? 'completed' : 'pending'}
              className={`relative flex gap-3.5 ${isLast ? 'pb-0' : compact ? 'pb-4' : 'pb-5'}`}
            >
              {/* Vertical Progress Line + Green Timeline Dot */}
              <div className="relative flex flex-col items-center shrink-0 w-7">
                <div
                  className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center border-2 transition-all duration-300 ${
                    step.completed
                      ? step.active
                        ? 'bg-[#16A34A] border-[#41D181] text-white shadow-[0_0_0_4px_rgba(65,209,129,0.28)]'
                        : 'bg-[#16A34A] border-[#16A34A] text-white'
                      : 'bg-white border-[#CBD8F0] text-[#4975B9]/70'
                  }`}
                >
                  {step.completed ? (
                    <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
                  ) : (
                    <span className="text-[11px] font-extrabold font-mono-tabular">
                      {step.stepNumber}
                    </span>
                  )}
                </div>

                {!isLast && (
                  <div
                    aria-hidden="true"
                    className={`w-[3px] flex-1 min-h-[24px] mt-1 rounded-full transition-colors duration-300 ${
                      lineFilled
                        ? 'bg-gradient-to-b from-[#16A34A] to-[#41D181]'
                        : step.completed
                          ? 'bg-gradient-to-b from-[#16A34A] to-[#CBD8F0]'
                          : 'bg-[#DCE6F7]'
                    }`}
                  />
                )}
              </div>

              {/* Step Content */}
              <div className="flex-1 min-w-0 pt-0.5 space-y-1.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p
                      className={`text-xs sm:text-sm font-display font-extrabold leading-snug ${
                        step.completed ? 'text-[#121B30]' : 'text-[#121B30]/55'
                      }`}
                    >
                      {step.title}
                    </p>
                    <p
                      className={`text-[11px] leading-relaxed ${
                        step.completed ? 'text-[#121B30]/70' : 'text-[#121B30]/45'
                      }`}
                    >
                      {step.description}
                    </p>
                  </div>

                  {step.active && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#16A34A] text-white text-[10px] font-extrabold shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                      Current
                    </span>
                  )}
                </div>

                {/* Date & Time */}
                {formattedTime && (
                  <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4975B9] font-mono-tabular">
                    <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>{formattedTime}</span>
                  </p>
                )}

                {/* Latest Admin Status Message for this Stage */}
                {step.message && (
                  <div
                    className={`rounded-xl px-3 py-2 text-xs leading-relaxed border flex items-start gap-2 ${
                      step.completed
                        ? 'bg-[#41D181]/12 border-[#41D181]/45 text-[#121B30]'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <MessageSquareText
                      className="w-3.5 h-3.5 text-[#16A34A] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="font-medium break-words">{step.message}</span>
                  </div>
                )}

                {/* Additional preserved historical updates within the same stage */}
                {extraEntries.length > 0 && (
                  <div className="pl-2 border-l-2 border-[#ACC0ED]/70 space-y-1.5 pt-1">
                    {extraEntries.map((hist, hIdx) => (
                      <div
                        key={`${hist.timestamp}-${hIdx}`}
                        className="text-[11px] text-[#121B30]/70 space-y-0.5"
                      >
                        <p className="font-medium break-words">{hist.message}</p>
                        <p className="text-[10px] font-mono-tabular text-[#4975B9]">
                          {formatTimelineDateTime(hist.timestamp)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
