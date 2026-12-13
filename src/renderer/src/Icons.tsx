const P = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }

export const IconInvoice = () => <svg {...P}><path d="M6 3h9l3 3v15H6z" /><path d="M9 9h6M9 13h6M9 17h4" /></svg>
export const IconCatalog = () => <svg {...P}><path d="M4 5h16M4 12h16M4 19h16" /><circle cx="8" cy="5" r="0.5" /><circle cx="8" cy="12" r="0.5" /><circle cx="8" cy="19" r="0.5" /></svg>
export const IconSettings = () => <svg {...P}><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1.2-3.5 4-5 7-5s5.8 1.5 7 5" /></svg>
export const IconDesign = () => <svg {...P}><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.9-.7-1.3-.7-2.1 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4c0-4.4-4-8.8-9-8.8z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10.5" cy="7" r="1" /><circle cx="15" cy="7.5" r="1" /></svg>
export const IconLock = () => <svg {...P}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
export const IconPlus = () => <svg {...P} width={16} height={16}><path d="M12 5v14M5 12h14" /></svg>
export const IconPrint = () => <svg {...P} width={16} height={16}><path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2M7 14h10v6H7z" /></svg>
export const IconPdf = () => <svg {...P} width={16} height={16}><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
export const IconTrash = () => <svg {...P} width={15} height={15}><path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" /></svg>
export const IconCheck = () => <svg {...P} width={16} height={16}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
export const IconCopy = () => <svg {...P} width={16} height={16}><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg>
export const IconArchive = () => <svg {...P} width={16} height={16}><rect x="3" y="4" width="18" height="4" rx="1" /><path d="M5 8v11h14V8M10 12h4" /></svg>

/** App-Logo (wie build/icon.svg), für die Seitenleiste. */
export const LogoMark = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden>
    <defs><linearGradient id="lm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3a8288" /><stop offset="1" stopColor="#245a5e" /></linearGradient></defs>
    <rect x="16" y="16" width="480" height="480" rx="108" fill="url(#lm)" />
    <path d="M150 96h160l72 72v248a24 24 0 0 1-24 24H150a24 24 0 0 1-24-24V120a24 24 0 0 1 24-24z" fill="#fff" />
    <path d="M310 96v56a16 16 0 0 0 16 16h56z" fill="#cfe3e4" />
    <rect x="168" y="200" width="120" height="20" rx="10" fill="#9fc3c5" />
    <rect x="168" y="244" width="176" height="20" rx="10" fill="#9fc3c5" />
    <path d="M190 344l42 42 86-92" fill="none" stroke="#2f6f73" strokeWidth="34" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
