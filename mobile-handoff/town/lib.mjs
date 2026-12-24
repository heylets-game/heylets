export * from "../phone.mjs";
import { open as o } from "../phone.mjs";
export const open=async()=>{const w=await o("http://localhost:5203"); const pl=w.player; w.player=async(...a)=>{let p; for(let i=0;i<4;i++){try{p=await pl(...a);break;}catch(e){if(i==3)throw e;}} 
 p.ready=async()=>{await p.page.waitForFunction(()=>{const b=document.querySelector(".hud-slot.bag"); if(!b)return false; const r=b.getBoundingClientRect(); const e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2); return b.contains(e);},null,{timeout:60000}); await p.sleep(400);};
 p.say=async(n,min=36)=>{console.log("== "+n);(await p.audit(min)).filter(l=>!/COVERED by|dev-corner|"Sound"|scrolled away|by button.primary.big/.test(l)).forEach(l=>console.log("  "+l));};
 p.snap=async(n,min)=>{await p.shot(n+".png");await p.say(n,min);};
 return p;}; return w;};
