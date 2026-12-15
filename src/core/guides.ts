/**
 * Hilfslinien nach DIN 5008 (Form B) für die Bildschirmvorschau: Anschriftfeld (entspricht dem Fenster
 * von DL- und C5/6-Umschlägen) mit Rücksendezone, Falz- und Lochmarken. Wird nur in die Vorschau eingefügt, nie ins PDF.
 * Die Lage bezieht sich auf das Blatt (.sheet, 210 mm breit, mittig mit 24 px Rand im Body).
 */
export function withGuides(html: string): string {
  const css = `<style>
@media screen {
  body { position: relative; }
  .gp-guides { position: absolute; top: 24px; left: max(24px, calc(50% - 105mm)); width: 210mm; height: 297mm; pointer-events: none; z-index: 10; font: 6.5pt/1.2 system-ui, sans-serif; color: #d2462e; }
  .gp-guides div { position: absolute; box-sizing: border-box; }
  .gp-guides .field { left: 20mm; top: 45mm; width: 85mm; height: 45mm; border: .6pt dashed #d2462e; background: rgba(210,70,46,.05); }
  .gp-guides .zone { left: 0; right: 0; top: 17.7mm; border-top: .5pt dotted #d2462e; }
  .gp-guides .lbl { position: absolute; top: -3.4mm; left: 0; white-space: nowrap; }
  .gp-guides .mark { left: 0; width: 6mm; border-top: .6pt solid #d2462e; }
  .gp-guides .mark span { position: absolute; left: 7mm; top: -1.6mm; white-space: nowrap; }
}
@media print { .gp-guides { display: none; } }
</style>`
  const div = `<div class="gp-guides" aria-hidden="true">
  <div class="field"><span class="lbl">Anschriftfeld = Fensterbereich (DIN 5008 Form B, 85 × 45 mm)</span><div class="zone"></div></div>
  <div class="mark" style="top:105mm"><span>Falzmarke</span></div>
  <div class="mark" style="top:148.5mm"><span>Lochmarke</span></div>
  <div class="mark" style="top:210mm"><span>Falzmarke</span></div>
</div>`
  return html.replace('</head>', `${css}</head>`).replace('</body>', `${div}</body>`)
}
