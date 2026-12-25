// Every screen's stylesheet, in the order the page reads them: where two rules weigh the same, the later sheet wins.
//
// Each sheet is still imported by the screen it belongs to. They are all listed here as well because some screens are
// fetched after the game has started (later.tsx, and React's `lazy` for the admin page): without this their sheets
// would be read after every other, and win where they now lose. Keep the order; a new screen's sheet goes at the end.

import "./ui/ask.css";
import "./admin/admin.css";
import "./atlas/muster.css";
import "./ui/voyagebar.css";
import "./fishing.css";
import "./ui/corners.css";
import "./ui/wood.css";
import "./builder.css";
import "./audio/sound.css";
import "./ui/changeMark.css";
import "./ui/altMore.css";
import "./welcome.css";
import "./mainmenu.css";
import "./ui/newsStar.css";
import "./book.css";
import "./detailedStats.css";
import "./ui/altFreeze.css";
import "./ui/slots.css";
import "./partyBags.css";
import "./render/camera.css";
import "./ui/topbar.css";
import "./atlas/atlas.css";
import "./shelf.css";
import "./party.css";
import "./roster.css";
import "./board/board.css";
import "./ui/hud.css";
import "./felling.css";
import "./hutDrops.css";
import "./quarry.css";
import "./gather.css";
import "./garden.css";
import "./heroSheet.css";
import "./emoteWheel.css";
import "./trade.css";
import "./works/works.css";
import "./chest/townchest.css";
import "./finishes.css";
import "./dialogue.css";
import "./pub.css";
import "./hut.css";
import "./works/smithy.css";
import "./atlas/bench.css";
import "./table.css";
import "./shoals.css";
import "./tide.css";
import "./winBanner.css";
import "./zone/zone.css";
import "./zone/fight.css";
import "./ui/helmwheel.css";
