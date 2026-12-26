import type { SVGProps } from "react";

type Props = SVGProps<SVGSVGElement> & { size?: number | string };

function glyph(outline: string, detail?: string) {
  return function Glyph({ size = 24, className = "", ...props }: Props) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
        aria-hidden="true" {...props} className={`bodi-icon ${className}`}>
        <path d={outline} />
        {detail && <path className="ink" d={detail} />}
      </svg>
    );
  };
}

export const House = glyph("M3 11Q2 9 5 7L10 3Q12 1 15 4L21 9V18Q21 21 17 21H7Q3 21 3 17Z", "M9 21V16Q12 12 15 16V21");
export const CalendarDays = glyph("M3 9V17Q3 21 8 21H16Q21 21 21 16V9Q21 5 17 5H7Q3 5 3 9ZM8 3V7M16 3V7", "M7 12H17M8 16H11");
export const ChartColumn = glyph("M3 4V17Q3 21 7 21H21", "M8 16V11M13 16V5M18 16V8");
export const Ellipsis = glyph("M5 12h.5M18.5 12h.5", "M12 12h.5");
export const FileText = glyph("M5 7Q5 3 9 3H14L20 9V17Q20 21 16 21H9Q5 21 5 17ZM14 3V9H20", "M9 13H15M9 17H12");
export const ListChecks = glyph("M11 7H21M11 16H18", "M2 7L4 9L8 4M2 16L4 18L8 13");
export const MessageSquareWarning = glyph("M3 9Q3 3 10 3H14Q21 3 21 10V12Q21 18 14 18H10L4 22Z", "M12 7V10M12 14h.1");
export const Settings = glyph("M3 7H8M15 7H21M3 17H10M17 17H21", "M8 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M11 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0");
export const Shield = glyph("M12 2Q16 5 21 5Q21 18 12 22Q3 18 3 5Q8 5 12 2Z", "M8 12L11 15L16 9");
export const Timer = glyph("M12 6a8 8 0 1 0 .1 0M9 2H15M18 8L20 6", "M12 10V14L15 15");
export const User = glyph("M4 21Q4 14 12 14T20 21Z", "M12 3a4 4 0 1 0 .1 0");
export const UserPlus = glyph("M2 21Q2 14 9 14T16 21ZM9 3a4 4 0 1 0 .1 0", "M16 9H22M19 6V12");
export const Users = glyph("M2 21Q2 14 9 14T16 21ZM9 3a4 4 0 1 0 .1 0", "M16 4Q22 7 16 11M18 15Q22 16 22 20");
export const ChevronDown = glyph("M5 9L10 14Q12 16 14 14L19 9");
export const Play = glyph("M6 5Q6 2 9 4L20 11Q21 12 20 13L9 20Q6 22 6 19Z");
export const Split = glyph("M5 21V15Q5 6 18 6M14 2L18 6L14 10", "M9 14Q12 18 20 18");
export const Trash2 = glyph("M3 6H21M9 3H15M5 6L6 18Q6 21 10 21H14Q18 21 18 18L19 6", "M10 11V16M14 11V16");
export const ArrowLeft = glyph("M21 12H4", "M11 5L4 12L11 19");
export const ArrowRight = glyph("M3 12H20", "M13 5L20 12L13 19");
export const ArrowUp = glyph("M12 21V4", "M5 11L12 4L19 11");
export const Check = glyph("M3 12L8 17Q9 18 10 17L21 5");
export const Minus = glyph("M4 12H20");
export const Plus = glyph("M4 12H20", "M12 4V20");
export const X = glyph("M5 5L19 19", "M19 5L5 19");
export const Activity = glyph("M2 13H6L10 4L14 20L17 11H22");
export const Coffee = glyph("M3 9H17V14Q17 21 10 21T3 14ZM17 10Q25 12 17 16", "M7 6Q5 4 7 2M12 6Q10 4 12 2");
export const Maximize2 = glyph("M3 14V21H10M21 10V3H14", "M3 21L9 15M21 3L15 9");
export const Minimize2 = glyph("M10 21V14H3M14 3V10H21", "M10 14L4 20M14 10L20 4");
export const Pause = glyph("M8 5V19", "M16 5V19");
export const Monitor = glyph("M2 8Q2 4 6 4H18Q22 4 22 8V14Q22 17 18 17H6Q2 17 2 14Z", "M12 17V21M8 21H16");
export const Cloud = glyph("M8 19Q1 19 2 13Q2 9 7 9Q11 0 17 7Q19 9 18 11Q23 12 22 16Q21 19 17 19Z", "M8 14H12");
export const LinkIcon = glyph("M9 8L6 11Q0 17 6 21Q10 23 15 17M15 16L19 12Q24 6 18 3Q14 1 10 6", "M9 15L15 9");
const dial = "M12 3a9 9 0 1 0 .1 0";
export const Clock3 = glyph(dial, "M12 7V12H17");
export const CircleHelp = glyph(dial, "M9 9C9 5 16 6 15 10Q15 11 12 13M12 17h.1");
export const History = glyph("M3 4V10H9M3 10A9 9 0 1 1 5 18", "M12 7V12L15 14");
export const Flag = glyph("M5 21V5Q9 2 13 5T21 5V14Q17 17 13 14T5 14");
export const MoonStar = glyph("M10 3A9 9 0 1 0 21 15Q9 17 10 3Z", "M17 3V9M14 6H20");
export const CalendarClock = glyph("M9 20H6Q3 20 3 16V8Q3 5 6 5H17Q20 5 20 9M8 3V7M15 3V7M3 10H11", "M17 12a5 5 0 1 0 .1 0M17 15V17H19");
