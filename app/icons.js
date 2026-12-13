// Small inline SVG icons (no dependency). All inherit currentColor.
const base = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
const I = (children) => function Icon({ size = 22, ...p }) { return <svg {...base} width={size} height={size} {...p}>{children}</svg>; };

export const MicIcon = I(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>);
export const HammerIcon = I(<path d="m14 7 3 3M5 21l9-9M13 4l2-2 7 7-2 2-2-1-3 3-4-4 3-3z" />);
export const RupeeIcon = I(<path d="M7 5h10M7 9h10M7 5c6 0 8 2 8 4s-2 4-8 4l8 6" />);
export const BookIcon = I(<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5zM4 19a2 2 0 0 1 2-2h13" />);
export const SpeakerIcon = I(<path d="M11 5 6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />);
export const WorkerIcon = I(<><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>);
export const BriefcaseIcon = I(<><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" /></>);
export const CheckIcon = I(<path d="m5 12 5 5L20 7" />);
export const CloseIcon = I(<path d="M6 6l12 12M18 6 6 18" />);
export const SendIcon = I(<path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" />);
export const ClockIcon = I(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>);
export const AlertIcon = I(<path d="M12 3 2 20h20L12 3zM12 10v4M12 17h.01" />);
export const ShieldIcon = I(<><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3z" /><path d="m9 12 2 2 4-4" /></>);
export const LinkIcon = I(<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />);
export const SparkIcon = I(<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" />);
export const ArrowUpIcon = I(<path d="M12 19V5M5 12l7-7 7 7" />);
export const ArrowDownIcon = I(<path d="M12 5v14M19 12l-7 7-7-7" />);
export const HomeIcon = I(<path d="M3 11 12 3l9 8M5 10v10h14V10M10 20v-6h4v6" />);
export const ListIcon = I(<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />);
export const WalletIcon = I(<><path d="M3 7a2 2 0 0 1 2-2h14v4M3 7v11a2 2 0 0 0 2 2h16V9H5a2 2 0 0 1-2-2z" /><path d="M16 14h2" /></>);
export const HelpIcon = I(<><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01" /></>);
export const EditIcon = I(<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />);
export const ChevronIcon = I(<path d="m9 6 6 6-6 6" />);
export const LogoutIcon = I(<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h10" />);
export const BackspaceIcon = I(<path d="M21 5H9l-6 7 6 7h12V5zM13 9l4 6M17 9l-4 6" />);

export const ChartIcon = I(<><path d="M3 3v18h18" /><path d="m7 15 4-5 3 3 5-7" /></>);
export const FingerprintIcon = I(<path d="M12 11v3a5 5 0 0 1-1 3M8 14a4 4 0 0 0 .5 2.5M16 10a4 4 0 0 0-8 0M5 10a7 7 0 0 1 14 0v1M19 14c0 3-1 5-2 6M12 14c0 3-1 5-2 6.5M5 14c0 2 .3 3.5 1 5" />);
export const PhoneIcon = I(<><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></>);
