import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, inject, input } from '@angular/core';
import { LocalizationService } from 'core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { ContainerInventoryItem } from 'shared/types/inventory/inventory.interface';
import { conditionOf, fmtDateTime, hasHold, isGateOut, locationCode, statusOf } from 'shared/types/inventory/inventory-view';
import { InventoryStoreService } from '../../inventory-store.service';

/** Card styles. One string, used on screen and in the print window, so what you see is what prints. */
export const CARD_CSS = `
.cc { box-sizing: border-box; width: 100%; max-width: 190mm; margin: 0 auto; padding: 14px 16px; border: 2px solid #0f2851; border-radius: 10px; background: #fff; color: #0f172a; font: 12px/1.4 system-ui, 'Segoe UI', Arial, sans-serif; }
.cc * { box-sizing: border-box; }
.cc-head { display: flex; justify-content: space-between; align-items: center; padding-bottom: 8px; border-bottom: 3px solid #f5b324; }
.cc-brand { font-size: 15px; font-weight: 800; color: #0f2851; }
.cc-brand b { color: #d99a00; }
.cc-doc { font-size: 10px; font-weight: 800; letter-spacing: 0.12em; color: #64748b; }
.cc-id { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: 12px 0; }
.cc-no { font-size: 26px; font-weight: 900; letter-spacing: 0.06em; font-family: ui-monospace, 'Courier New', monospace; color: #0f2851; }
.cc-sub { margin-top: 2px; color: #475569; font-weight: 600; }
.cc-pill { padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 800; border: 1.5px solid; white-space: nowrap; }
.cc-green { color: #166534; background: #dcfce7; border-color: #16a34a; }
.cc-blue { color: #1e40af; background: #dbeafe; border-color: #2563eb; }
.cc-gray { color: #334155; background: #f1f5f9; border-color: #94a3b8; }
.cc-red { color: #991b1b; background: #fee2e2; border-color: #dc2626; }
.cc-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.cc-sec { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; break-inside: avoid; }
.cc-sec h4 { margin: 0 0 6px; font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: #0f2851; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
.cc-sec dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 10px; margin: 0; }
.cc-sec dt { color: #64748b; }
.cc-sec dd { margin: 0; font-weight: 700; text-align: right; overflow-wrap: anywhere; }
.cc-foot { display: flex; justify-content: space-between; margin-top: 10px; padding-top: 6px; border-top: 1px dashed #94a3b8; font-size: 10px; color: #64748b; }
@media (max-width: 640px) { .cc-grid { grid-template-columns: 1fr; } .cc-no { font-size: 20px; } }
`;

/** Prints one element (a card) on its own, through a hidden frame, so the rest of the page never prints. */
export function printElement(el: HTMLElement, title: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  const safe = title.replace(/[<>&]/g, '');
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${safe}</title><style>${CARD_CSS}@page{size:A5 landscape;margin:8mm}body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${el.outerHTML}</body></html>`);
  doc.close();
  // Let the frame lay out before printing, then tidy up.
  setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1000);
  }, 150);
}

/**
 * Printable container card: who it is, what it carries, where it is and how long it has been here.
 * Values the gate or yard system does not provide show a dash, never an invented value.
 */
@Component({
  selector: 'app-container-card',
  standalone: true,
  imports: [TranslatePipe],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [CARD_CSS],
  template: `
    <article class="cc" aria-label="Container card">
      <header class="cc-head">
        <span class="cc-brand">Prosper <b>SmartYard</b></span>
        <span class="cc-doc">{{ 'INVENTORY.CONTAINER_CARD_UPPER' | translate }}</span>
      </header>
      <div class="cc-id">
        <div>
          <div class="cc-no">{{ c().containerNo }}</div>
          <div class="cc-sub">{{ c().sizeType }} · {{ c().fullEmpty }} · {{ c().cargoType ?? 'Import' }}</div>
        </div>
        <span class="cc-pill" [class]="'cc-pill cc-' + tone()">{{ status() }}</span>
      </div>
      <section class="cc-grid">
        @for (s of sections(); track s.title) {
          <div class="cc-sec">
            <h4>{{ s.title }}</h4>
            <dl>
              @for (r of s.rows; track r[0]) {<dt>{{ r[0] }}</dt><dd>{{ r[1] }}</dd>}
            </dl>
          </div>
        }
      </section>
      <footer class="cc-foot"><span>{{ 'INVENTORY.PRINTED' | translate }} {{ printedAt }}</span><span>{{ c().containerNo }}</span></footer>
    </article>
  `,
})
export class ContainerCardComponent {
  private readonly store = inject(InventoryStoreService);
  private readonly i18n = inject(LocalizationService);
  public readonly c = input.required<ContainerInventoryItem>();
  public readonly printedAt = fmtDateTime(new Date().toISOString());

  public readonly status = computed(() => statusOf(this.c()));
  public readonly tone = computed(() => {
    const s = this.status();
    return s === 'Gate-Out' ? 'gray' : s === 'Special Hold' ? 'red' : s === 'Export' ? 'blue' : 'green';
  });

  public readonly sections = computed<{ title: string; rows: [string, string][] }[]>(() => {
    const c = this.c();
    const out = isGateOut(c);
    const holds = this.store.activeHolds(c);
    const slot = c.block && c.block !== '-' ? locationCode(c) : '';
    const kg = (n?: number | string) => (n ? `${Number(n).toLocaleString('en-US')} kg` : '—');
    const cond = conditionOf(c) + (c.warningText ? ` (${c.warningText})` : '');
    return [
      {
        title: this.i18n.translate('INVENTORY.CONTAINER'),
        rows: [
          [this.i18n.translate('GATE_EVENTS.ISO_CODE'), c.isoCode ?? '—'],
          [this.i18n.translate('INVENTORY.SEAL_NO'), c.sealNo ?? '—'],
          [this.i18n.translate('GATE_EVENTS.TARE_WEIGHT'), kg(c.tareWeight)],
          [this.i18n.translate('INVENTORY.GROSS_WEIGHT'), kg(c.grossWeightKg)],
          [this.i18n.translate('GATE_EVENTS.CONDITION'), cond],
        ],
      },
      {
        title: this.i18n.translate('INVENTORY.SHIPMENT'),
        rows: [
          [this.i18n.translate('FILTER.LINE'), c.line || '—'],
          [this.i18n.translate('INVENTORY.CUSTOMER_CHA'), c.customerName ?? '—'],
          [this.i18n.translate('INVENTORY.BOOKING_NO'), c.bookingNo ?? '—'],
          [this.i18n.translate('INVENTORY.BOE_BL_NO'), c.blNumber ?? '—'],
          [this.i18n.translate('INVENTORY.CARGO'), c.cargoDescription ?? '—'],
        ],
      },
      {
        title: this.i18n.translate('INVENTORY.YARD_GATE'),
        rows: [
          [this.i18n.translate('INVENTORY.YARD_SLOT'), slot || this.i18n.translate('INVENTORY.NOT_PLACED')],
          [this.i18n.translate('TABLE.GATE_IN'), fmtDateTime(c.arrivalDate)],
          [this.i18n.translate('INVENTORY.GATE_OUT'), out ? fmtDateTime(c.lastUpdated) : '—'],
          [this.i18n.translate('INVENTORY.DWELL'), `${c.daysInYard} ${this.i18n.translate(c.daysInYard === 1 ? 'INVENTORY.DAY' : 'INVENTORY.DAYS')}`],
          [this.i18n.translate('INVENTORY.HOLD'), holds.length ? holds.map((h) => h.type).join(', ') : hasHold(c) ? c.holds : this.i18n.translate('COMMON.NONE')],
        ],
      },
    ];
  });
}
