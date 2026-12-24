// One model, piece of gear, catch or sound, opened by hand (`pnpm look`): the game's own labs, each opened at what was
// asked for, with no server or login. (On the page's own clock, not the scenes' one.)

import { createRoot } from "react-dom/client";
import "../../src/client/styles.css";
import "../../src/client/theme.css";
import { devTools } from "../../src/client/devTools";

const asked = new URLSearchParams(location.search);
const start = asked.get("start") ?? undefined;
const nowhere = () => {};
devTools.set(true);

/** Each lab, by what it shows (find.ts Kind). The wardrobe reads what it opens at from the page's address itself. */
const LABS: Record<string, () => Promise<React.ReactNode>> = {
  figure: async () => {
    const { default: FigureLab } = await import("../../src/client/FigureLab");
    return <FigureLab me={{ character: null }} start={start} onClose={nowhere} />;
  },
  gear: async () => {
    const { default: WardrobeLab } = await import("../../src/client/WardrobeLab");
    return <WardrobeLab />;
  },
  catch: async () => {
    const { CatchGallery } = await import("../../src/client/CatchGallery");
    return <CatchGallery start={start} onLeave={nowhere} />;
  },
  sound: async () => {
    const { default: SoundLab } = await import("../../src/client/SoundLab");
    return <SoundLab start={start} onClose={nowhere} />;
  },
  models: async () => {
    const { default: ModelLab } = await import("../../src/client/ModelLab");
    return <ModelLab start={start} />;
  },
  scenery: async () => {
    const { default: SceneryLab } = await import("../../src/client/SceneryLab");
    return <SceneryLab />;
  },
};
const lab = LABS[asked.get("what") ?? ""];
const root = createRoot(document.getElementById("root")!);
if (lab) void lab().then((shown) => root.render(shown));
else root.render(<p>There is nothing of that kind to look at: {Object.keys(LABS).join(", ")}.</p>);
