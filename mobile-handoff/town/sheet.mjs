import { chromium } from "playwright-core"; import {readFileSync} from "fs";
const [out,...fs]=process.argv.slice(2);
const b=await chromium.launch({channel:"chrome",headless:true});
const p=await b.newPage({viewport:{width:1000,height:700}});
await p.setContent(`<body style="margin:0;background:#f0f;display:inline-flex;gap:8px;align-items:flex-start">${fs.map(f=>`<img src="data:image/png;base64,${readFileSync(f+".png").toString("base64")}">`).join("")}</body>`);
await p.waitForTimeout(300); const s=await p.evaluate(()=>({width:document.body.offsetWidth,height:document.body.offsetHeight})); await p.setViewportSize(s);
await p.screenshot({path:out+".png"}); await b.close();
