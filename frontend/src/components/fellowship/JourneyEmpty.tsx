import type { ReactNode } from "react";

const ink = "#183f38",
  cream = "#fff3d4",
  gold = "#f5b857",
  rust = "#c25330",
  teal = "#4d9788";
const scenes = {
  tent: (
    <g>
      <path fill={gold} d="M61 103 101 40l48 9 34 53Z" />
      <path fill={rust} d="m101 40 48 9 34 53-43 3Z" />
      <path fill={ink} d="m80 104 21-49 20 49Z" />
      <path fill={cream} d="m101 55 20 49 13-1Z" />
      <path
        d="M101 40 71 106M101 40l39 66M101 41V16"
        stroke={ink}
        strokeWidth="2"
      />
      <path fill={rust} d="M102 16q11 8 27 3-8 14-27 10Z" />
      <path d="M145 64l16 28m-8-31 14 25" stroke={gold} strokeWidth="2" />
    </g>
  ),
  map: (
    <g transform="rotate(-7 120 71)">
      <path
        fill={cream}
        stroke={ink}
        strokeWidth="2"
        d="M68 38 104 49l34-12 34 11v62l-34-10-34 11-36-11Z"
      />
      <path fill="#a9cec0" d="M69 40l34 10v60L69 99ZM138 39l33 10v59l-33-9Z" />
      <path
        d="M72 56q23 0 39 23t58 9"
        stroke={teal}
        strokeWidth="7"
        fill="none"
      />
      <path
        d="M82 88c40 13 18-46 65-23"
        stroke={ink}
        strokeDasharray="4 5"
        strokeWidth="2"
        fill="none"
      />
      <circle cx="82" cy="88" r="4" fill={ink} />
      <path
        fill={rust}
        d="M147 66c-5-8-17-21-17-30a17 17 0 1 1 34 0c0 9-12 22-17 30Z"
      />
      <circle cx="147" cy="36" r="7" fill={cream} />
    </g>
  ),
  letter: (
    <g transform="rotate(7 120 70)">
      <path fill={rust} d="M72 58 120 19l48 39v46H72Z" />
      <path fill={cream} d="M83 35h74v57H83Z" />
      <path stroke={teal} strokeWidth="3" d="M94 47h23M94 56h45M94 65h30" />
      <path fill={gold} d="m72 57 48 28 48-28v48H72Z" />
      <path fill="#e98543" d="m72 105 48-30 48 30Z" />
      <circle cx="120" cy="81" r="8" fill={rust} />
      <circle cx="144" cy="46" r="6" fill={gold} />
    </g>
  ),
  fire: (
    <g>
      <path
        d="m84 94 69 12m-67 0 69-12"
        stroke={ink}
        strokeWidth="10"
        strokeLinecap="round"
      />
      <path
        fill={rust}
        d="M120 99Q79 96 96 50l10 14q-4-14 18-49 2 27 13 34l7-9q23 52-24 59"
      />
      <path fill={gold} d="M119 98q-27-3-10-31l5 10 10-37q30 58-5 58" />
      <path fill={cream} d="M120 97q-10-3 4-25 9 22-4 25" />
      <path
        stroke={rust}
        strokeWidth="3"
        strokeLinecap="round"
        d="m90 36-4-7m23 1-1 4m41-5 3-8"
      />
    </g>
  ),
  wallet: (
    <g transform="rotate(-6 120 74)">
      <rect x="74" y="44" width="90" height="56" rx="9" fill={ink} />
      <path d="m86 56 4-25 60 8-3 20" fill={cream} />
      <path d="m97 57 5-29 59 11-3 23" fill={teal} />
      <rect x="74" y="53" width="96" height="54" rx="9" fill={rust} />
      <path
        d="M81 60h81v40H81Z"
        stroke={gold}
        strokeDasharray="3 4"
        fill="none"
      />
      <rect x="138" y="70" width="36" height="20" rx="7" fill={ink} />
      <circle cx="148" cy="80" r="4" fill={cream} />
      {[76, 96].map((x, i) => (
        <g key={x}>
          <circle
            cx={x}
            cy={93 + i * 4}
            r="15"
            fill={gold}
            stroke={rust}
            strokeWidth="2"
          />
          <circle
            cx={x}
            cy={93 + i * 4}
            r="10"
            fill="none"
            stroke={cream}
            strokeWidth="2"
          />
        </g>
      ))}
    </g>
  ),
  compass: (
    <g transform="rotate(24 120 72)">
      <circle
        cx="120"
        cy="27"
        r="10"
        fill="none"
        stroke={ink}
        strokeWidth="5"
      />
      <circle
        cx="120"
        cy="72"
        r="40"
        fill={gold}
        stroke={ink}
        strokeWidth="3"
      />
      <circle cx="120" cy="72" r="33" fill={cream} />
      <path d="M120 42 110 72h20Z" fill={rust} />
      <path d="M120 102 110 72h20Z" fill={ink} />
      <path
        stroke={teal}
        strokeWidth="2"
        d="M91 72h10m38 0h10m-48-20 6 6m26 28 6 6m0-40-6 6m-26 28-6 6"
      />
      <circle cx="120" cy="72" r="5" fill={gold} />
    </g>
  ),
  photo: (
    <g transform="rotate(-9 120 70)">
      <rect
        x="79"
        y="22"
        width="82"
        height="85"
        fill={cream}
        stroke={ink}
        strokeWidth="2"
      />
      <path fill="#a9cec0" d="M86 29h68v58H86Z" />
      <circle cx="136" cy="44" r="10" fill={gold} />
      <path fill={teal} d="m86 78 28-34 40 40v3H86Z" />
      <path fill={ink} d="m86 87 22-17 15 6 13-14 18 14v11Z" />
      <path stroke={rust} strokeWidth="3" d="M105 97h30" />
    </g>
  ),
};

export type JourneyScene = keyof typeof scenes;

export function JourneyIllustration({ scene }: { scene: JourneyScene }) {
  return (
    <svg
      viewBox="0 0 240 128"
      aria-hidden="true"
      focusable="false"
      className="mx-auto block h-24 w-auto max-w-full sm:h-28"
    >
      <circle
        cx="125"
        cy="65"
        r="57"
        fill={scene === "fire" ? "#98b5b2" : "#f9dfab"}
      />
      <circle cx="160" cy="39" r="16" fill={cream} />
      <path fill="#9fc2ac" d="m13 99 51-54 26 24 46-22 28 20 23-16 40 48Z" />
      <path fill={cream} d="m48 62 16-17 14 13-9-2-4 7-5-6Z" />
      <path fill={teal} d="M12 101q45-50 111-13 50-41 105 13Z" />
      <ellipse cx="120" cy="102" rx="108" ry="10" fill="#83aa79" />
      <ellipse cx="120" cy="105" rx="73" ry="6" fill={ink} opacity=".28" />
      <path
        stroke={ink}
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
        d="M43 29q6-1 10 4 3-6 9-6m7-9q4-1 7 3 2-4 6-4"
      />
      {[32, 48, 193, 207].map((x, i) => (
        <g
          key={x}
          transform={
            "translate(" +
            x +
            " 102) scale(" +
            (i === 1 || i === 2 ? 1 : 0.65) +
            ")"
          }
          fill={ink}
        >
          <path d="M-2 0v-9h-11l8-13h-6l8-13h-5l8-17 8 17H3l8 13H5l8 13H2v9Z" />
        </g>
      ))}
      {scenes[scene]}
    </svg>
  );
}

export function JourneyEmpty({
  scene,
  title,
  description,
  children,
}: {
  scene: JourneyScene;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-xl space-y-3 rounded-3xl border bg-card px-5 py-6 text-center sm:py-8">
      <JourneyIllustration scene={scene} />
      <div role="status" className="space-y-2 break-words">
        <h2 className="font-display text-2xl font-semibold">{title}</h2>
        {description && (
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}
