import type { ReactNode } from "react";

/** 16px stroke icons (Lucide-style paths), inherit currentColor. */
function Svg({ children, size = 16 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="block mx-auto">
      {children}
    </svg>
  );
}

export const IconChevronUp = () => <Svg><path d="m18 15-6-6-6 6" /></Svg>;
export const IconChevronDown = () => <Svg><path d="m6 9 6 6 6-6" /></Svg>;

export const IconBulletList = () => (
  <Svg>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <circle cx="4" cy="6" r="1" fill="currentColor" />
    <circle cx="4" cy="12" r="1" fill="currentColor" />
    <circle cx="4" cy="18" r="1" fill="currentColor" />
  </Svg>
);

export const IconNumberedList = () => (
  <Svg>
    <path d="M10 6h10M10 12h10M10 18h10" />
    <path d="M4 4h1v4M4 8h2" />
    <path d="M4 14.5a1.2 1.2 0 0 1 2 .9c0 .8-2 1.6-2 2.6h2" />
  </Svg>
);

export const IconChecklist = () => (
  <Svg>
    <rect x="3" y="4" width="6" height="6" rx="1" />
    <path d="m3.5 17 2 2 3.5-4" />
    <path d="M13 7h8M13 17h8" />
  </Svg>
);

export const IconDiagram = () => (
  <Svg>
    <rect x="3" y="3" width="7" height="5" rx="1" />
    <rect x="14" y="16" width="7" height="5" rx="1" />
    <circle cx="17.5" cy="6" r="3" />
    <path d="M6.5 8v5.5a2 2 0 0 0 2 2H14M10 5.5h4.5" />
  </Svg>
);

export const IconTable = () => (
  <Svg>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
  </Svg>
);

export const IconRowAdd = () => (
  <Svg>
    <rect x="3" y="3" width="18" height="8" rx="1" />
    <path d="M12 15v6M9 18h6" />
  </Svg>
);
export const IconRowDelete = () => (
  <Svg>
    <rect x="3" y="3" width="18" height="8" rx="1" />
    <path d="M9 18h6" />
  </Svg>
);
export const IconColAdd = () => (
  <Svg>
    <rect x="3" y="3" width="8" height="18" rx="1" />
    <path d="M15 12h6M18 9v6" />
  </Svg>
);
export const IconColDelete = () => (
  <Svg>
    <rect x="3" y="3" width="8" height="18" rx="1" />
    <path d="M15 12h6" />
  </Svg>
);
export const IconTableDelete = () => (
  <Svg>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="m9 9 6 6M15 9l-6 6" />
  </Svg>
);

export const IconImage = () => (
  <Svg>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <circle cx="9" cy="9" r="2" />
    <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
  </Svg>
);

export const IconCode = () => <Svg><path d="m16 18 6-6-6-6M8 6l-6 6 6 6" /></Svg>;

export const IconLink = () => (
  <Svg>
    <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7" />
    <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7" />
  </Svg>
);

export const IconChevronRight = () => <Svg><path d="m9 6 6 6-6 6" /></Svg>;
export const IconPlus = () => <Svg><path d="M12 5v14M5 12h14" /></Svg>;
export const IconCheck = () => <Svg><path d="M20 6 9 17l-5-5" /></Svg>;
export const IconMore = () => (
  <Svg>
    <circle cx="5" cy="12" r="1.2" fill="currentColor" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    <circle cx="19" cy="12" r="1.2" fill="currentColor" />
  </Svg>
);
export const IconSearch = () => <Svg><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></Svg>;
export const IconFiles = () => <Svg><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></Svg>;
export const IconFilePlus = () => (
  <Svg>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5M12 11v6M9 14h6" />
  </Svg>
);
export const IconFolderPlus = () => (
  <Svg>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    <path d="M12 10.5v5M9.5 13h5" />
  </Svg>
);
export const IconSidebar = () => (
  <Svg>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M9 4v16" />
  </Svg>
);
export const IconSettings = () => (
  <Svg>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Svg>
);
export const IconMinimize = () => <Svg><path d="M5 12h14" /></Svg>;
export const IconMaximize = () => <Svg><rect x="5" y="5" width="14" height="14" rx="1" /></Svg>;
export const IconRestore = () => (
  <Svg>
    <rect x="4" y="8" width="12" height="12" rx="1" />
    <path d="M8 8V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-3" />
  </Svg>
);
export const IconClose = () => <Svg><path d="M6 6l12 12M18 6 6 18" /></Svg>;

/** Tiny sidebar glyphs (13px). */
export const IconNote = () => (
  <Svg size={11}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
  </Svg>
);
export const IconFolderSmall = () => (
  <Svg size={14}>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </Svg>
);

export const IconLineSpacing = () => (
  <Svg>
    <path d="M11 6h10M11 12h10M11 18h10" />
    <path d="m3 8 3-3 3 3M3 16l3 3 3-3M6 5v14" />
  </Svg>
);
export const IconPin = () => (
  <Svg size={12}>
    <path d="M12 17v5M9 3h6l-1 6 4 4H6l4-4z" />
  </Svg>
);

export const IconFilePlusLarge = () => (
  <Svg size={20}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5M12 11v6M9 14h6" />
  </Svg>
);

/** "Compose": square with a pencil (new note button). */
export const IconCompose = () => (
  <Svg size={20}>
    <path d="M12 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
    <path d="M18.4 2.6a2 2 0 0 1 2.9 2.9L12 14.8l-3.9 1 1-3.9z" />
  </Svg>
);

/* Workspaces */
export const IconHome = () => (
  <Svg size={14}>
    <path d="M3 10.5 12 3l9 7.5" />
    <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
  </Svg>
);
export const IconBook = () => (
  <Svg size={14}>
    <path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z" />
    <path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z" />
  </Svg>
);
export const IconBriefcase = () => (
  <Svg size={14}>
    <rect x="2" y="7" width="20" height="14" rx="2" />
    <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
    <path d="M2 13h20" />
  </Svg>
);
export const IconLineNumbers = () => (
  <Svg>
    <path d="M10 6h11M10 12h11M10 18h11" />
    <path d="M4 5h1.5v4M4 9h3" />
    <path d="M4 15.5a1.5 1.5 0 0 1 3 0c0 1.5-3 2-3 3.5h3" />
  </Svg>
);
export const IconArrowLeft = () => (
  <Svg>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </Svg>
);
export const IconArrowRight = () => (
  <Svg>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Svg>
);
