/* ============================================================================
   PerformanceOS — standalone build (no framework, no build step)
   Ported from PerformanceOS-App.jsx. Charts are hand-drawn SVG.
   Fixture data shaped like Garmin MCP tool outputs; swap for real data later.
   ========================================================================== */
(function () {
  "use strict";

  /* ------------------------------ helpers -------------------------------- */
  const pad2 = (n) => String(Math.round(n)).padStart(2, "0");
  const mmss = (s) => Math.floor(s / 60) + ":" + pad2(s % 60);
  const pace = mmss;
  const hm = (min) => Math.floor(min / 60) + "h " + Math.round(min % 60) + "m";
  const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const shortDate = (d) => d.getDate() + " " + MON[d.getMonth()];
  const epley = (w, r) => Math.round(w * (1 + r / 30));
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

  function mulberry32(seed){return function(){seed|=0;seed=(seed+0x6d2b79f5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}
  function genSeries(o){const rnd=mulberry32(o.seed);const out=[];const today=new Date("2026-07-03T00:00:00");for(let i=0;i<o.n;i++){const base=o.start+(o.end-o.start)*(i/(o.n-1));let v=base+(rnd()*2-1)*o.noise;if(o.min!=null)v=Math.max(o.min,v);if(o.max!=null)v=Math.min(o.max,v);v=o.decimals?+v.toFixed(o.decimals):Math.round(v);const d=new Date(today);d.setDate(d.getDate()-(o.n-1-i)*(o.weekly?7:1));out.push({date:d,value:v});}return out;}
  function regression(v){const n=v.length;let sx=0,sy=0,sxy=0,sxx=0;v.forEach((y,x)=>{sx+=x;sy+=y;sxy+=x*y;sxx+=x*x;});const slope=(n*sxy-sx*sy)/(n*sxx-sx*sx||1);return{slope,intercept:(sy-slope*sx)/n};}
  function rolling(v,w){return v.map((_,i)=>{const s=Math.max(0,i-w+1);const sl=v.slice(s,i+1);return +(sl.reduce((a,b)=>a+b,0)/sl.length).toFixed(2);});}
  const esc = (s) => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const ic = (name, px) => '<span class="ic" style="--s:' + (px||16) + 'px"><i data-lucide="' + name + '"></i></span>';

  /* ------------------------------ fixtures ------------------------------- */
  // Race goal — default demo; overridden from data/<profile>/profile.json (race block) in loadLiveData().
  let RACE = {
    name:"Gold Coast T100", event:"Olympic Triathlon",
    date:new Date("2027-03-20T07:00:00"), goal:"Sub-3:00", goalSec:10800,
    splits:[
      {sport:"swim",label:"Swim",dist:"1.5 km",targetSec:1620,projSec:1740},
      {sport:"t1",  label:"T1",  dist:"",      targetSec:120, projSec:140},
      {sport:"bike",label:"Bike",dist:"40 km", targetSec:4440,projSec:4620},
      {sport:"t2",  label:"T2",  dist:"",      targetSec:90,  projSec:100},
      {sport:"run", label:"Run", dist:"10 km", targetSec:3480,projSec:3660}
    ]
  };
  const TODAY = new Date("2026-07-03T00:00:00"); // anchors any legacy demo fixtures
  const daysToRace = () => Math.max(0, Math.round((RACE.date - new Date()) / 86400000));
  const splitSum = (k) => RACE.splits.reduce((a,s)=>a+(s[k]||0),0);  // target/proj finish seconds
  const SPORT_ICON = { swim:"droplets", t1:"layers", bike:"bike", t2:"layers", run:"footprints" };
  // h:mm:ss finish-time formatter (race totals/splits that run over an hour)
  const hms = (s) => { s=Math.max(0,Math.round(s)); const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),ss=s%60; return h>0?h+":"+pad2(m)+":"+pad2(ss):m+":"+pad2(ss); };
  // Weekly check-in destination. To point at a Claude Project later, change ONLY this
  // one value to your project URL (e.g. "https://claude.ai/project/<id>"); nothing else changes.
  const COACH_BASE = "https://claude.ai/new";
  const round2 = (v) => (typeof v === "number" && isFinite(v)) ? String(+v.toFixed(2)) : v;

  const SCORES = [
    {key:"performance",label:"Performance",value:74,src:"Garmin Training Status",accent:"warm",note:"Productive — VO\u2082max trending up over the block.",inputs:[["Training Status","Productive"],["VO\u2082max trend","+2 in 90d"],["Acute load","420 / balanced"]]},
    {key:"recovery",label:"Recovery",value:81,src:"HRV \u00b7 RHR \u00b7 Sleep",accent:"cool",note:"HRV in normal range, RHR low. You are recovered.",inputs:[["HRV vs baseline","62 ms \u00b7 normal"],["Resting HR","48 bpm"],["Sleep score","78"]]},
    {key:"readiness",label:"Readiness",value:76,src:"Garmin Training Readiness",accent:"cool",note:"Green to train. Body Battery recharged to 62 overnight.",inputs:[["Training Readiness","76 / High"],["Body Battery","62"],["Sleep debt","-0h20"]]},
    {key:"consistency",label:"Consistency",value:88,src:"Sessions vs plan \u00b7 4 wk",accent:"warm",note:"13 of 15 planned sessions hit. Streak holding.",inputs:[["Sessions completed","13 / 15"],["Weeks on plan","4 / 4"],["Long runs hit","4 / 4"]]}
  ];

  const METRICS = [
    {key:"vo2",label:"VO\u2082 Max",icon:"gauge",unit:"",value:"46",polarity:"up",chart:"line",group:"Fitness",gen:{start:44,end:46,noise:0.4,min:40,decimals:1,seed:11}},
    {key:"load",label:"Training Load",icon:"activity",unit:"",value:"420",polarity:"neutral",chart:"line",group:"Fitness",sub:"ACWR 1.12",gen:{start:340,end:420,noise:40,min:150,seed:66}},
    {key:"css",label:"Swim CSS",icon:"droplets",unit:"/100m",value:"1:48",polarity:"down",chart:"line",group:"Swim",isTime:true,gen:{start:112,end:108,noise:2,decimals:0,seed:201}},
    {key:"swimdist",label:"Weekly Swim",icon:"waves",unit:"km",value:"4.8",polarity:"up",chart:"bar",group:"Swim",gen:{start:3,end:6,noise:0.6,min:1.5,weekly:true,decimals:1,seed:202}},
    {key:"ftp",label:"Bike FTP",icon:"zap",unit:"W",value:"248",polarity:"up",chart:"line",group:"Bike",gen:{start:232,end:248,noise:4,decimals:0,seed:203}},
    {key:"bikedist",label:"Weekly Bike",icon:"route",unit:"km",value:"165",polarity:"up",chart:"bar",group:"Bike",gen:{start:110,end:185,noise:18,min:60,weekly:true,seed:204}},
    {key:"threshold",label:"Run Threshold",icon:"zap",unit:"/km",value:"5:35",polarity:"down",chart:"line",group:"Run",isTime:true,gen:{start:345,end:335,noise:4,decimals:0,seed:133}},
    {key:"rundist",label:"Weekly Run",icon:"footprints",unit:"km",value:"34",polarity:"up",chart:"bar",group:"Run",gen:{start:24,end:38,noise:5,min:12,weekly:true,seed:205}},
    {key:"hrv",label:"HRV",icon:"heart-pulse",unit:"ms",value:"62",polarity:"up",chart:"line",group:"Recovery",gen:{start:58,end:62,noise:5,min:40,seed:22}},
    {key:"sleep",label:"Sleep Score",icon:"moon",unit:"",value:"78",polarity:"up",chart:"line",group:"Recovery",gen:{start:74,end:78,noise:8,min:40,max:100,seed:33}},
    {key:"rhr",label:"Resting HR",icon:"heart",unit:"bpm",value:"48",polarity:"down",chart:"line",group:"Recovery",gen:{start:52,end:48,noise:2,min:42,seed:44}},
    {key:"battery",label:"Body Battery",icon:"battery-charging",unit:"",value:"62",polarity:"up",chart:"line",group:"Recovery",gen:{start:60,end:62,noise:14,min:5,max:100,seed:55}},
    {key:"wdist",label:"Weekly Distance",icon:"route",unit:"km",value:"42",polarity:"up",chart:"bar",group:"Running",gen:{start:30,end:42,noise:5,min:12,weekly:true,seed:77}},
    {key:"wtime",label:"Weekly Time",icon:"timer",unit:"",value:"4h 10m",polarity:"up",chart:"bar",group:"Running",fmt:hm,gen:{start:180,end:250,noise:25,min:60,weekly:true,seed:88}},
    {key:"pb5",label:"5 km PB",icon:"trophy",unit:"",value:"28:50",polarity:"down",chart:"line",group:"Running",isTime:true,badge:"PB",gen:{start:1810,end:1730,noise:6,decimals:0,seed:111}},
    {key:"pb10",label:"10 km PB",icon:"trophy",unit:"",value:"61:38",polarity:"down",chart:"line",group:"Running",isTime:true,badge:"PB",gen:{start:3820,end:3698,noise:10,decimals:0,seed:122}},
    {key:"weight",label:"Current Weight",icon:"scale",unit:"kg",value:"74.5",polarity:"neutral",chart:"line",group:"Recovery",neutralCopy:true,gen:{start:75.6,end:74.5,noise:0.4,decimals:1,seed:99}},
    {key:"bench",label:"Bench 1RM",icon:"dumbbell",unit:"kg",value:"82",polarity:"up",chart:"line",group:"Strength",badge:"est.",gen:{start:77,end:82,noise:1.2,decimals:0,seed:144}},
    {key:"squat",label:"Squat 1RM",icon:"dumbbell",unit:"kg",value:"110",polarity:"up",chart:"line",group:"Strength",badge:"est.",gen:{start:100,end:110,noise:2,decimals:0,seed:155}},
    {key:"deadlift",label:"Deadlift 1RM",icon:"dumbbell",unit:"kg",value:"140",polarity:"up",chart:"line",group:"Strength",badge:"est.",gen:{start:130,end:140,noise:2.5,decimals:0,seed:166}}
  ];
  const byKey = (k) => METRICS.find((m) => m.key === k);

  // Projected FINISH time (seconds) across the block; band = confidence range. Goal line = RACE.goalSec.
  const TRAJECTORY = [
    {wk:"W1",p:11100,lo:10860,hi:11400},{wk:"W3",p:10920,lo:10680,hi:11220},
    {wk:"W5",p:10740,lo:10500,hi:11040},{wk:"W7",p:10560,lo:10320,hi:10860},
    {wk:"W9",p:10440,lo:10200,hi:10740},{wk:"W11",p:10380,lo:10140,hi:10680},
    {wk:"W13",p:10320,lo:10080,hi:10620},{wk:"Race",p:10260,lo:10020,hi:10560}
  ];
  const EXECUTION = { score:86, parts:[["Workout completion",92],["Target compliance",84],["Recovery compliance",80],["Consistency",88]] };
  const AGENTS = [
    {name:"Split Projector",icon:"flag",tone:"ok",ts:"2h ago",out:"Projected finish 2:51:00 — inside sub-3:00 by ~9 min. The run leg is the swing factor on race day."},
    {name:"Swim Focus",icon:"droplets",tone:"warn",ts:"3h ago",out:"Swim is your biggest gap to target (+2:00). CSS trending down — the two technique swims are working; frequency ramps to 3 at week 9."},
    {name:"Brick Readiness",icon:"layers",tone:"ok",ts:"1d ago",out:"Run-off-bike pace held within ~10s/km of your open-run pace on the last brick. Durability is building."},
    {name:"Transition Coach",icon:"timer",tone:"ok",ts:"1d ago",out:"T1+T2 rehearsed in every brick. ~30s on the table vs a slick race — keep drilling the swim-to-bike flow."},
    {name:"Recovery Read",icon:"heart-handshake",tone:"ok",ts:"6h ago",out:"Sleep 78, RHR 48, HRV normal. Fully recovered — cleared for the next quality block across all three sports."},
    {name:"Weekly Review",icon:"brain",tone:"idle",ts:"Runs Mon 6am",out:"Next automated weekly review scheduled across swim, bike and run: load, recovery and split projection."}
  ];
  const SESSIONS = [
    {date:"Sat 28 Nov",sport:"brick",type:"Brick · ride + run",detail:"35 km + 2 km off bike",metric:"T1→T2 drilled",hr:142},
    {date:"Thu 26 Nov",sport:"run",type:"Endurance run",detail:"6.0 km",metric:"5:58/km",hr:146},
    {date:"Wed 25 Nov",sport:"run",type:"Quality · strides+tempo",detail:"7.2 km",metric:"5:48/km",hr:162},
    {date:"Tue 24 Nov",sport:"bike",type:"Z2 aerobic",detail:"38 km",metric:"HR 142",hr:142},
    {date:"Mon 23 Nov",sport:"swim",type:"Technique",detail:"1.6 km",metric:"CSS 1:48/100m",hr:0}
  ];
  const SPORT_MIX = [ {name:"Swim",value:20,color:"var(--cool)"},{name:"Bike",value:42,color:"var(--bike)"},{name:"Run",value:28,color:"var(--coral)"},{name:"Strength",value:10,color:"var(--str)"} ];
  const INJURY = { flags:[ {label:"Acute:chronic ratio",value:"1.12",tone:"ok",note:"Balanced (0.8\u20131.3)"},{label:"Training monotony",value:"1.4",tone:"ok",note:"Varied enough"},{label:"Easy-day intensity",value:"creep",tone:"warn",note:"Z3 drift on easy runs"} ] };

  let PHASES = [
    {wk:"W1",date:"18 May",phase:"Build",quality:"Intervals"},{wk:"W2",date:"25 May",phase:"Build",quality:"Quality"},
    {wk:"W3",date:"1 Jun",phase:"Build",quality:"Intervals"},{wk:"W4",date:"8 Jun",phase:"Recovery",quality:"Quality"},
    {wk:"W5",date:"15 Jun",phase:"Build",quality:"Intervals"},{wk:"W6",date:"22 Jun",phase:"Build",quality:"Intervals"},
    {wk:"W7",date:"29 Jun",phase:"Build",quality:"6\u00d7800 @5:40\u20135:50"},{wk:"W8",date:"6 Jul",phase:"Build",quality:"Tempo 20\u2032"},
    {wk:"W9",date:"13 Jul",phase:"Build",quality:"8\u00d7400 @5:15\u20135:25"},{wk:"W10",date:"20 Jul",phase:"Recovery",quality:"Progression 8k"},
    {wk:"W11",date:"27 Jul",phase:"Build",quality:"3\u00d72km @5:45\u20135:50"},{wk:"W12",date:"3 Aug",phase:"Peak",quality:"5\u00d71km @5:50\u20135:55"},
    {wk:"W13",date:"10 Aug",phase:"Build",quality:"Tempo 25\u2032"},{wk:"W14",date:"17 Aug",phase:"Benchmark",quality:"5k time trial"},
    {wk:"W15",date:"24 Aug",phase:"Taper",quality:"4\u00d7400 @5k pace"},{wk:"W16",date:"31 Aug",phase:"Taper",quality:"Sharpen 6\u00d7400 @GP"},
    {wk:"W17",date:"7 Sep",phase:"Race",quality:"3\u00d7800 \u2192 race"}
  ];
  // These three describe the active plan. They default to the built-in demo block
  // and are replaced by data/<profile>/plan.json when it loads (applyPlan).
  let CURRENT_WEEK = 7;
  let BLOCK_START = new Date("2026-05-18T00:00:00");
  const DAYS = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

  const SPORT = {
    easy:{icon:"footprints",color:"var(--cool)"}, quality:{icon:"zap",color:"var(--warm)"},
    long:{icon:"footprints",color:"var(--coral)"}, strides:{icon:"footprints",color:"var(--cool)"},
    bike:{icon:"bike",color:"var(--bike)"}, push:{icon:"dumbbell",color:"var(--str)"},
    pull:{icon:"dumbbell",color:"var(--str)"}, legs:{icon:"dumbbell",color:"var(--str)"},
    mobility:{icon:"waves",color:"var(--muted)"}, rest:{icon:"bed",color:"var(--muted)"},
    swim:{icon:"droplets",color:"var(--cool)"}, brick:{icon:"layers",color:"var(--warm)"}
  };
  const HARD = ["quality","long","legs"];

  const WEEKS = [
    {ph:"Build",mon:{easy:"4 km"},q:{t:"Interval session",tg:"Quality reps"},long:{t:"Long run \u00b7 6 km"},fri:"recovery"},
    {ph:"Build",mon:{easy:"4.5 km"},q:{t:"Quality session",tg:"Controlled effort"},long:{t:"Long run \u00b7 5 km"},fri:"recovery"},
    {ph:"Build",mon:{easy:"5 km"},q:{t:"Interval session",tg:"Quality reps"},long:{t:"Long run \u00b7 8 km"},fri:"recovery"},
    {ph:"Recovery",mon:{easy:"4.5 km"},q:{t:"Quality session",tg:"Easy quality"},long:{t:"Long run \u00b7 6 km"},fri:"recovery"},
    {ph:"Build",mon:{cyc:"Zone 2 ride",easy:"5.5 km"},q:{t:"Interval session",tg:"Quality reps"},long:{t:"Long run \u00b7 7 km"},fri:"recovery"},
    {ph:"Build",mon:{cyc:"Zone 2 ride \u00b7 45 min",easy:"5 km"},q:{t:"Interval session",tg:"Quality reps"},long:{t:"Long run \u00b7 8 km"},fri:"bike"},
    {ph:"Build",mon:{cyc:"Zone 2 ride \u00b7 45 min",easy:"5 km",str:true},q:{t:"6 \u00d7 800 m",tg:"5:40\u20135:50/km \u00b7 2\u2032 jog",key:true},long:{t:"Long run \u00b7 9 km",tg:"Last 2 km @ goal pace if good"},fri:"bike-mob"},
    {ph:"Build",mon:{cyc:"Zone 2 ride \u00b7 45 min",easy:"5.5 km"},q:{t:"Tempo \u00b7 20 min",tg:"5:55\u20136:05/km"},long:{t:"Long run \u00b7 10 km"},fri:"bike"},
    {ph:"Build",mon:{cyc:"Zone 2 ride \u00b7 45\u201360 min",easy:"6 km"},q:{t:"8 \u00d7 400 m",tg:"5:15\u20135:25/km"},long:{t:"Long run \u00b7 11 km"},fri:"bike"},
    {ph:"Recovery",mon:{cyc:"Zone 2 ride \u00b7 40 min",easy:"5 km"},q:{t:"Progression run \u00b7 8 km",tg:"Build to goal pace"},long:{t:"Long run \u00b7 9 km"},fri:"bike",thu:"Legs \u00b7 reduced volume"},
    {ph:"Build",mon:{cyc:"Zone 2 ride \u00b7 45\u201360 min",easy:"6 km"},q:{t:"3 \u00d7 2 km",tg:"5:45\u20135:50/km"},long:{t:"Long run \u00b7 12 km",tg:"Final 3 km @ goal pace"},fri:"bike"},
    {ph:"Peak",mon:{cyc:"Zone 2 ride \u00b7 60 min",easy:"6 km"},q:{t:"5 \u00d7 1 km",tg:"5:50\u20135:55/km"},long:{t:"Long run \u00b7 13 km",tg:"Final 3 km @ goal pace"},fri:"bike"},
    {ph:"Build",mon:{cyc:"Zone 2 ride \u00b7 60 min",easy:"6 km"},q:{t:"Tempo \u00b7 25 min",tg:"Sustained effort"},long:{t:"Long run \u00b7 12 km"},fri:"bike"},
    {ph:"Benchmark",mon:{cyc:"Zone 2 ride \u00b7 45 min",easy:"5 km"},q:{t:"5 km benchmark TT",tg:"Controlled — calibration",key:true},long:{t:"Long run \u00b7 10 km",tg:"Middle 5 km @ goal pace"},fri:"bike",thu:"Legs \u00b7 light"},
    {ph:"Taper",mon:{cyc:"Zone 2 ride \u00b7 40 min",easy:"5 km"},q:{t:"4 \u00d7 400 m",tg:"5k pace \u00b7 full recovery"},long:{t:"Easy long run \u00b7 8 km"},fri:"bike",tue:"Push \u00b7 reduced",thu:"Legs \u00b7 activation only"},
    {ph:"Taper",mon:{cyc:"Zone 2 ride \u00b7 40 min",easy:"5 km"},q:{t:"6 \u00d7 400 m",tg:"Goal pace \u00b7 sharp & short"},long:{t:"Easy long run \u00b7 9 km",tg:"Middle 3 km @ goal pace"},fri:"bike",tue:"Push \u00b7 reduced",thu:"Legs \u00b7 activation only"},
    {ph:"Race",mon:{cyc:"Zone 2 ride \u00b7 30 min",easy:"4 km",str:true},q:{t:"3 \u00d7 800 m",tg:"Goal pace 5:58\u20136:00/km",key:true},long:{t:"Shake-out \u00b7 20 min",tg:"+ 4 strides"},fri:"bike",tue:"Push \u00b7 light",thu:"Legs \u00b7 mobility only",race:true}
  ];
  function statusFor(dt, kind){ if(kind==="rest") return "rest"; const t=dt.getTime(), n=TODAY.getTime(); return t<n?"done":t===n?"today":"upcoming"; }
  function buildWeek(spec, n){
    const mon0 = addDays(BLOCK_START, (n-1)*7); const D = {};
    DAYS.forEach((d,di)=>{ D[d]={date:shortDate(addDays(mon0,di)), sessions:[]}; });
    const dt=(di)=>addDays(mon0,di);
    const mk=(day,di,kind,title,target,comp,extra)=>{ const s=Object.assign({id:"w"+n+"-"+day+"-"+D[day].sessions.length,kind:kind,title:title,target:target,comp:comp,status:statusFor(dt(di),kind)}, extra||{}); D[day].sessions.push(s); };
    if(spec.mon.cyc) mk("Mon",0,"bike",spec.mon.cyc,"HR 135\u2013150","hr");
    if(spec.mon.easy) mk("Mon",0,"easy","Easy run \u00b7 "+spec.mon.easy,"HR 140\u2013155","hr");
    if(spec.mon.str) mk("Mon",0,"strides","4 \u00d7 20 sec strides","Relaxed speed","none");
    mk("Tue",1,"push",spec.tue?("Strength \u00b7 "+spec.tue):"Strength \u00b7 Push","Maintain \u00b7 low soreness","load");
    mk("Wed",2,"pull","Strength \u00b7 Pull","Maintain \u00b7 low soreness","load");
    mk("Wed",2,"quality",spec.q.t,spec.q.tg||"Quality effort","pace",spec.q.key?{keystone:true}:null);
    mk("Thu",3,"legs",spec.thu?("Strength \u00b7 "+spec.thu):"Strength \u00b7 Legs","Challenging \u00b7 avoid deep soreness","load");
    if(spec.fri==="recovery") mk("Fri",4,"mobility","Recovery & mobility","Loosen up","none");
    else if(spec.fri==="bike-mob"){ mk("Fri",4,"bike","Zone 2 ride","HR 135\u2013150","hr"); mk("Fri",4,"mobility","Mobility & recovery","Loosen up","none"); }
    else mk("Fri",4,"bike","Zone 2 ride","HR 135\u2013150","hr");
    mk("Sat",5,"long",spec.long.t,spec.long.tg||"Aerobic \u00b7 easy",spec.long.tg?"pace":"hr",spec.long.key?{keystone:true}:null);
    if(spec.race) mk("Sun",6,"long","\ud83c\udfc3 Bridge to Brisbane \u00b7 10 km","Sub-60 \u00b7 5:58\u20136:00/km","pace",{keystone:true});
    else mk("Sun",6,"rest","Rest","Full recovery","none");
    return D;
  }
  function buildSchedule(){ const s={}; WEEKS.forEach((spec,i)=>{ s[i+1]=buildWeek(spec,i+1); }); return s; }
  const WEEK_RANGE = (n) => shortDate(addDays(BLOCK_START,(n-1)*7)) + " \u2013 " + shortDate(addDays(BLOCK_START,(n-1)*7+6));

  /* ---- Plan loaded from data/<profile>/plan.json (falls back to demo above) ---- */
  function buildScheduleFromPlan(plan){
    const s={}; const start=new Date(plan.blockStart+"T00:00:00");
    plan.weeks.forEach((wk,i)=>{
      const n=i+1, mon0=addDays(start,(n-1)*7), D={};
      DAYS.forEach((d,di)=>{
        const dt=addDays(mon0,di);
        const sessions=(wk.days&&wk.days[d]?wk.days[d]:[]).map((x,idx)=>({
          id:"w"+n+"-"+d+"-"+idx, kind:x.kind, title:x.title, target:x.target,
          comp:x.comp||"none", status:statusFor(dt,x.kind), keystone:!!x.keystone,
          detail:x.detail||null
        }));
        D[d]={date:shortDate(dt), sessions:sessions};
      });
      s[n]=D;
    });
    return s;
  }
  function phasesFromPlan(plan){
    const start=new Date(plan.blockStart+"T00:00:00");
    return plan.weeks.map((w,i)=>({wk:"W"+(i+1), date:shortDate(addDays(start,i*7)), phase:w.phase, quality:w.quality}));
  }
  function applyPlan(plan){
    if(!plan || !Array.isArray(plan.weeks) || !plan.weeks.length) return false;
    BLOCK_START=new Date(plan.blockStart+"T00:00:00");
    // Current week = where we are in the block by the calendar, so it advances on
    // its own as the weeks pass; fall back to the plan's currentWeek if needed.
    const elapsed=Math.floor((Date.now()-BLOCK_START.getTime())/(7*86400000));
    const byDate=isFinite(elapsed)?elapsed+1:(plan.currentWeek||1);
    CURRENT_WEEK=Math.min(Math.max(1, byDate), plan.weeks.length);
    PHASES=phasesFromPlan(plan);
    state.schedule=buildScheduleFromPlan(plan);
    state.week=CURRENT_WEEK;   // open on the current week, not the stale demo default
    return true;
  }
  function guardrails(week){ const out=[]; for(let i=0;i<DAYS.length-1;i++){ const a=week[DAYS[i]].sessions.some((s)=>HARD.indexOf(s.kind)>=0); const b=week[DAYS[i+1]].sessions.some((s)=>HARD.indexOf(s.kind)>=0); if(a&&b) out.push(DAYS[i]+" and "+DAYS[i+1]+" are back-to-back hard days — 48h between hard efforts is the target."); } return out; }

  // Prescribed strength work per session kind \u2014 the session-detail modal reads
  // the block matching the session's `kind` (legs / push / pull) so the exercises
  // always match the session label. Weights are starting guides.
  const STRENGTH_SETS = {
    legs: { label:"Lower body + core", liftName:"Back Squat", ex:[
      {name:"Back Squat", main:true, sets:[[80,5],[90,5],[100,3]]},
      {name:"Romanian Deadlift", sets:[[70,8],[80,8]]},
      {name:"Walking Lunges", sets:[[20,12],[20,12]]},
      {name:"Standing Calf Raise", sets:[[60,15],[60,15],[60,15]]},
      {name:"Seated Calf Raise", sets:[[40,15],[40,15]]},
      {name:"Hamstring Curl", sets:[[35,12],[35,12]]},
      {name:"Hanging Knee Raise", sets:[["-",15],["-",15]]},
      {name:"Plank", sets:[["-","45s"],["-","45s"],["-","45s"]]}
    ]},
    push: { label:"Upper push + core", liftName:"Bench Press", ex:[
      {name:"Barbell Bench Press", main:true, sets:[[60,8],[65,6],[70,5]]},
      {name:"Overhead Press", sets:[[40,8],[42.5,6]]},
      {name:"Incline DB Press", sets:[[24,10],[26,8]]},
      {name:"Weighted Dips", sets:[["BW",10],["BW",8]]},
      {name:"Lateral Raise", sets:[[10,15],[10,15],[10,12]]},
      {name:"Triceps Pushdown", sets:[[27.5,12],[27.5,10]]},
      {name:"Cable Woodchop", sets:[[15,12],[15,12]]},
      {name:"Plank", sets:[["-","45s"],["-","45s"]]}
    ]},
    pull: { label:"Upper pull + core", liftName:"Deadlift", ex:[
      {name:"Deadlift", main:true, sets:[[100,5],[110,3],[120,2]]},
      {name:"Pull-ups", sets:[["BW",8],["BW",7],["BW",6]]},
      {name:"Barbell Row", sets:[[60,10],[65,8]]},
      {name:"Lat Pulldown", sets:[[55,12],[55,10]]},
      {name:"Face Pull", sets:[[20,15],[20,15]]},
      {name:"Barbell Curl", sets:[[30,10],[30,10]]},
      {name:"Hammer Curl", sets:[[14,12],[14,12]]},
      {name:"Dead Bug", sets:[["-",12],["-",12]]}
    ]}
  };
  const ATTRIBUTION = [
    {block:"Weeks 1\u20136 \u00b7 Base",delta:-80,why:"Aerobic base from long runs and easy volume — VO\u2082max 44 \u2192 45.5."},
    {block:"Week 7 \u00b7 Threshold (6\u00d7800)",delta:-14,why:"First goal-pace-minus reps nudged your threshold pace down."},
    {block:"Zone 2 cycling support",delta:-9,why:"Extra aerobic load without the running impact."},
    {block:"Strength maintenance",delta:-3,why:"Held running economy and power through the block."}
  ];

  /* ------------------------------- state --------------------------------- */
  // Which profile is being viewed. From ?u=<id>, sanitised to a safe slug so it
  // can never escape the data/<profile>/ folder. Defaults to "cjf".
  const PROFILE = ((new URLSearchParams(location.search).get("u") || "cjf")
    .toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 32)) || "cjf";

  const state = {
    view:"Dashboard",
    modal:null,            // {type:'metric', key, win} | {type:'score',key} | {type:'goal'} | {type:'session', id}
    live:null,             // set to {syncedAt, source} once live Garmin data is applied
    profile:PROFILE,       // active profile id
    profileName:PROFILE,   // display name, filled from data/profiles.json
    dashboard:"performance", // "performance" | "prenatal" — from profile.json
    pregnancy:null,        // prenatal state from profile.json (status, trimester, clearedByProvider)
    week:CURRENT_WEEK,
    schedule:buildSchedule(),
    oneRM:{ bench:{v:82,src:"est",date:"2 Jul"}, squat:{v:110,src:"est",date:"28 Jun"}, deadlift:{v:140,src:"est",date:"25 Jun"} }
  };
  const effMetric = (m) => state.oneRM[m.key] ? Object.assign({}, m, {value:String(state.oneRM[m.key].v), badge:state.oneRM[m.key].src==="manual"?"manual":"est."}) : m;

  /* --------------------------- SVG chart helpers ------------------------- */
  function niceDomain(vals){ let mn=Math.min.apply(null,vals), mx=Math.max.apply(null,vals); if(mn===mx){mn-=1;mx+=1;} const pad=(mx-mn)*0.08; return [mn-pad, mx+pad]; }
  function polyline(pts, stroke, width, dash){ return '<polyline points="'+pts+'" fill="none" stroke="'+stroke+'" stroke-width="'+width+'"'+(dash?' stroke-dasharray="'+dash+'"':'')+'/>'; }

  function lineChart(rows, opts){
    const W=580,H=220,pL=46,pR=10,pT=10,pB=22; opts=opts||{};
    const keys=["value"].concat(opts.avg?["avg"]:[]).concat(opts.trend?["trend"]:[]);
    let all=[]; rows.forEach(r=>keys.forEach(k=>{ if(r[k]!=null) all.push(r[k]); }));
    const dom=niceDomain(all); const n=rows.length;
    const x=(i)=> pL + (W-pL-pR)*(n<2?0:(i/(n-1)));
    const y=(v)=> pT + (H-pT-pB)*(1-(v-dom[0])/((dom[1]-dom[0])||1));
    const fmtY=opts.fmtY||round2;
    let g="";
    for(let t=0;t<=3;t++){ const v=dom[0]+(dom[1]-dom[0])*t/3; const yy=y(v); g+='<line x1="'+pL+'" y1="'+yy+'" x2="'+(W-pR)+'" y2="'+yy+'" stroke="var(--line)" stroke-width="1"/>'; g+='<text class="cx" x="'+(pL-6)+'" y="'+(yy+3)+'" text-anchor="end">'+fmtY(v)+'</text>'; }
    let xl=""; const step=Math.max(1,Math.round(n/6));
    for(let i=0;i<n;i+=step){ xl+='<text class="cx" x="'+x(i)+'" y="'+(H-6)+'" text-anchor="middle">'+esc(rows[i].label)+'</text>'; }
    const line=(k,st,w,d)=> polyline(rows.map((r,i)=> r[k]==null?"":(x(i)+","+y(r[k]))).filter(Boolean).join(" "), st, w, d);
    let series="";
    if(opts.trend) series+=line("trend","var(--muted)",1.2,"5 4");
    if(opts.avg) series+=line("avg","var(--cool)",1.6);
    series+=line("value","var(--warm)",2.2);
    return svgWrap(W,H, g+xl+series);
  }
  function barChart(rows, opts){
    const W=580,H=220,pL=46,pR=10,pT=10,pB=22; opts=opts||{};
    let all=rows.map(r=>r.value); if(opts.avg) rows.forEach(r=>all.push(r.avg));
    const dom=[0, Math.max.apply(null,all)*1.1]; const n=rows.length;
    const x=(i)=> pL + (W-pL-pR)*(n<2?0.5:(i/(n-1)));
    const y=(v)=> pT + (H-pT-pB)*(1-(v-dom[0])/((dom[1]-dom[0])||1));
    const fmtY=opts.fmtY||round2;
    let g="";
    for(let t=0;t<=3;t++){ const v=dom[0]+(dom[1]-dom[0])*t/3; const yy=y(v); g+='<line x1="'+pL+'" y1="'+yy+'" x2="'+(W-pR)+'" y2="'+yy+'" stroke="var(--line)" stroke-width="1"/>'; g+='<text class="cx" x="'+(pL-6)+'" y="'+(yy+3)+'" text-anchor="end">'+fmtY(v)+'</text>'; }
    const bw=Math.max(4,(W-pL-pR)/n*0.6);
    let bars=""; rows.forEach((r,i)=>{ const yy=y(r.value); bars+='<rect x="'+(x(i)-bw/2)+'" y="'+yy+'" width="'+bw+'" height="'+(H-pB-yy)+'" rx="3" fill="var(--warm)"/>'; });
    let xl=""; const step=Math.max(1,Math.round(n/6));
    for(let i=0;i<n;i+=step){ xl+='<text class="cx" x="'+x(i)+'" y="'+(H-6)+'" text-anchor="middle">'+esc(rows[i].label)+'</text>'; }
    let avg=""; if(opts.avg) avg=polyline(rows.map((r,i)=>x(i)+","+y(r.avg)).join(" "),"var(--cool)",2);
    return svgWrap(W,H, g+bars+xl+avg);
  }
  function trajectoryChart(){
    const W=560,H=200,pL=54,pR=10,pT=8,pB=20; const d=TRAJECTORY; const n=d.length;
    let mn=Math.min.apply(null,d.map(r=>r.lo).concat([RACE.goalSec]));
    let mx=Math.max.apply(null,d.map(r=>r.hi).concat([RACE.goalSec]));
    const pad=(mx-mn)*0.10||60; const dom=[mn-pad, mx+pad];
    const x=(i)=> pL + (W-pL-pR)*(i/(n-1));
    const y=(v)=> pT + (H-pT-pB)*(1-(v-dom[0])/(dom[1]-dom[0]));
    let g=""; for(let t=0;t<=3;t++){ const v=dom[0]+(dom[1]-dom[0])*t/3; const yy=y(v); g+='<line x1="'+pL+'" y1="'+yy+'" x2="'+(W-pR)+'" y2="'+yy+'" stroke="var(--line)"/>'; g+='<text class="cx" x="'+(pL-6)+'" y="'+(yy+3)+'" text-anchor="end">'+hms(v)+'</text>'; }
    const up=d.map((r,i)=>x(i)+","+y(r.hi)); const lo=d.map((r,i)=>x(i)+","+y(r.lo)).reverse();
    const band='<polygon points="'+up.concat(lo).join(" ")+'" fill="var(--warm)" fill-opacity="0.14"/>';
    const line=polyline(d.map((r,i)=>x(i)+","+y(r.p)).join(" "),"var(--warm)",2.4);
    const goalY=y(RACE.goalSec);
    const goal='<line x1="'+pL+'" y1="'+goalY+'" x2="'+(W-pR)+'" y2="'+goalY+'" stroke="var(--good)" stroke-dasharray="5 4"/><text class="cx" x="'+(W-pR)+'" y="'+(goalY-4)+'" text-anchor="end" fill="var(--good)">'+esc(RACE.goal)+'</text>';
    let xl=""; d.forEach((r,i)=>{ xl+='<text class="cx" x="'+x(i)+'" y="'+(H-5)+'" text-anchor="middle">'+esc(r.wk)+'</text>'; });
    return svgWrap(W,H, g+band+line+goal+xl);
  }
  function pieChart(data){
    const cx=75,cy=75,r=62,ir=40; let a=-Math.PI/2; let out="";
    const total=data.reduce((s,d)=>s+d.value,0);
    data.forEach(d=>{ const ang=d.value/total*Math.PI*2; const a2=a+ang;
      const x1=cx+r*Math.cos(a),y1=cy+r*Math.sin(a),x2=cx+r*Math.cos(a2),y2=cy+r*Math.sin(a2);
      const xi1=cx+ir*Math.cos(a2),yi1=cy+ir*Math.sin(a2),xi2=cx+ir*Math.cos(a),yi2=cy+ir*Math.sin(a);
      const large=ang>Math.PI?1:0;
      out+='<path d="M'+x1+','+y1+' A'+r+','+r+' 0 '+large+' 1 '+x2+','+y2+' L'+xi1+','+yi1+' A'+ir+','+ir+' 0 '+large+' 0 '+xi2+','+yi2+' Z" fill="'+d.color+'"/>';
      a=a2;
    });
    return '<svg viewBox="0 0 150 150" style="width:150px;height:150px">'+out+'</svg>';
  }
  function paceChart(){
    const rows=RUNS.slice().reverse(); const W=580,H=210,pL=46,pR=10,pT=10,pB=22;
    const vals=rows.map(r=>r.paceSec); const dom=niceDomain(vals.concat([335]));
    const n=rows.length; const x=(i)=> pL+(W-pL-pR)*(n<2?0.5:i/(n-1));
    const y=(v)=> pT+(H-pT-pB)*((v-dom[0])/((dom[1]-dom[0])||1)); // not inverted: higher pace(sec)=slower=lower on chart? keep slower at top
    const yy=(v)=> pT+(H-pT-pB)*(1-(v-dom[0])/((dom[1]-dom[0])||1));
    let g=""; for(let t=0;t<=3;t++){ const v=dom[0]+(dom[1]-dom[0])*t/3; const gy=yy(v); g+='<line x1="'+pL+'" y1="'+gy+'" x2="'+(W-pR)+'" y2="'+gy+'" stroke="var(--line)"/>'; g+='<text class="cx" x="'+(pL-6)+'" y="'+(gy+3)+'" text-anchor="end">'+mmss(v)+'</text>'; }
    const thY=yy(335); g+='<line x1="'+pL+'" y1="'+thY+'" x2="'+(W-pR)+'" y2="'+thY+'" stroke="var(--cool)" stroke-dasharray="4 4"/><text class="cx" x="'+(pL+4)+'" y="'+(thY-4)+'" fill="var(--cool)">threshold 5:35</text>';
    const line=polyline(rows.map((r,i)=>x(i)+","+yy(r.paceSec)).join(" "),"var(--warm)",2.4);
    let dots=""; rows.forEach((r,i)=>{ dots+='<circle cx="'+x(i)+'" cy="'+yy(r.paceSec)+'" r="3" fill="var(--warm)"/>'; });
    let xl=""; rows.forEach((r,i)=>{ xl+='<text class="cx" x="'+x(i)+'" y="'+(H-6)+'" text-anchor="middle">'+esc(r.date.split(" ").slice(0,2).join(" "))+'</text>'; });
    return svgWrap(W,H,g+line+dots+xl);
  }
  function ringSVG(value){ const r=30,c=2*Math.PI*r; return '<svg width="78" height="78" viewBox="0 0 78 78"><g transform="rotate(-90 39 39)"><circle cx="39" cy="39" r="'+r+'" stroke="var(--track)" stroke-width="7" fill="none"/><circle cx="39" cy="39" r="'+r+'" stroke="var(--warm)" stroke-width="7" fill="none" stroke-linecap="round" stroke-dasharray="'+c+'" stroke-dashoffset="'+(c*(1-value/100))+'"/></g><text x="39" y="45" text-anchor="middle" class="num" font-size="22" fill="var(--text)">'+value+'</text></svg>'; }
  function svgWrap(W,H,inner){ return '<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:100%" preserveAspectRatio="none"><style>.cx{fill:var(--muted);font-size:10px;font-family:var(--font-b)}</style>'+inner+'</svg>'; }

  /* ----------------------------- components ------------------------------ */
  function section(title, hint, inner){ return '<section><div class="sec-head"><h3>'+title+'</h3>'+(hint?'<span class="sec-hint">'+hint+'</span>':'')+'</div>'+inner+'</section>'; }
  function cardHead(icon, title, sub, right){ return '<div class="card-head"><div><span class="card-title">'+ic(icon,16)+' '+title+'</span>'+(sub?'<div class="card-sub">'+sub+'</div>':'')+'</div>'+(right||'')+'</div>'; }

  function metricCard(m0){
    const m=effMetric(m0);
    return '<button class="pcard lift" data-action="metric" data-key="'+m.key+'" style="text-align:left;padding:15px;display:flex;flex-direction:column;gap:10px">'
      +'<div style="display:flex;justify-content:space-between;align-items:center">'
      +'<span style="display:inline-flex;align-items:center;gap:8px;color:var(--dim);font-size:12px;font-weight:600">'+ic(m.icon,15)+' '+m.label+'</span>'
      +'<span style="display:inline-flex;gap:6px;align-items:center">'+(m.badge?'<em class="badge" style="font-style:normal">'+m.badge+'</em>':'')+'<span style="width:6px;height:6px;border-radius:6px;background:var(--cool);display:inline-block"></span></span>'
      +'</div>'
      +'<div style="display:flex;align-items:baseline;gap:6px"><span class="num" style="font-size:26px;font-weight:600;color:var(--text)">'+m.value+'</span><span style="color:var(--muted);font-size:12px">'+m.unit+'</span></div>'
      +'<div style="display:flex;justify-content:space-between;align-items:center"><span style="font-size:11px;color:var(--muted)">'+(m.sub||"90-day trend")+'</span>'+ic("chevron-right",15)+'</div></button>';
  }
  function metricGrid(keys){ return '<div class="gridM">'+keys.map(k=>metricCard(byKey(k))).join("")+'</div>'; }
  function scoreCard(s){
    const accent=s.accent==="warm"?"var(--warm)":"var(--cool)";
    return '<button class="pcard lift" data-action="score" data-key="'+s.key+'" style="text-align:left;padding:18px;display:flex;flex-direction:column;gap:10px;min-height:138px">'
      +'<div style="display:flex;justify-content:space-between;align-items:center"><span style="font-size:12.5px;color:var(--dim);font-weight:600">'+s.label+'</span><span style="font-size:10.5px;color:var(--muted)">'+s.src+'</span></div>'
      +'<div style="display:flex;align-items:baseline;gap:8px"><span class="num" style="font-size:42px;font-weight:600;color:var(--text);line-height:1">'+s.value+'</span><span style="color:var(--muted);font-size:13px">/100</span></div>'
      +'<div style="height:4px;border-radius:4px;background:var(--track);overflow:hidden"><div style="width:'+s.value+'%;height:100%;background:'+accent+';border-radius:4px"></div></div>'
      +'<span style="font-size:11.5px;color:var(--dim);line-height:1.35">'+s.note+'</span></button>';
  }
  function splitBreakdown(){
    const tgt=splitSum("targetSec"), proj=splitSum("projSec");
    const colorFor=(sp)=> sp==="swim"?"var(--cool)":sp==="bike"?"var(--bike)":sp==="run"?"var(--coral)":"var(--muted)";
    const bar='<div style="display:flex;height:12px;border-radius:7px;overflow:hidden;margin:2px 0 12px">'+RACE.splits.map(s=>'<div title="'+esc(s.label)+'" style="width:'+(s.projSec/proj*100)+'%;background:'+colorFor(s.sport)+'"></div>').join("")+'</div>';
    const head='<div style="display:flex;align-items:center;gap:10px;padding:0 0 6px;font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px"><span style="width:16px"></span><span style="flex:1">Leg</span><span style="min-width:62px;text-align:right">Target</span><span style="min-width:62px;text-align:right">Proj</span></div>';
    const rows=RACE.splits.map(s=>{ const t=s.sport==="t1"||s.sport==="t2"; return '<div style="display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid var(--line)">'
      +'<span style="width:16px;color:'+(t?"var(--muted)":colorFor(s.sport))+'">'+ic(SPORT_ICON[s.sport]||"dot",13)+'</span>'
      +'<span style="flex:1;font-size:12.5px;color:'+(t?"var(--muted)":"var(--text)")+';font-weight:'+(t?"400":"600")+'">'+esc(s.label)+(s.dist?' <span style="color:var(--muted);font-weight:400">· '+esc(s.dist)+'</span>':'')+'</span>'
      +'<span class="num" style="font-size:12.5px;color:var(--muted);min-width:62px;text-align:right">'+hms(s.targetSec)+'</span>'
      +'<span class="num" style="font-size:12.5px;color:var(--dim);min-width:62px;text-align:right">'+hms(s.projSec)+'</span></div>'; }).join("");
    const total='<div style="display:flex;align-items:center;gap:10px;padding:10px 0 0"><span style="width:16px"></span><span style="flex:1;font-size:13px;font-weight:700;color:var(--text)">Finish</span><span class="num" style="min-width:62px;text-align:right;font-weight:700;color:var(--good)">'+hms(tgt)+'</span><span class="num" style="min-width:62px;text-align:right;font-weight:700;color:var(--warm)">'+hms(proj)+'</span></div>';
    return '<div>'+bar+head+rows+total+'</div>';
  }
  function goalHero(clickable){
    const proj=splitSum("projSec"), onTrack=proj<RACE.goalSec, margin=RACE.goalSec-proj;
    return '<div class="pcard hero-card'+(clickable?' lift':'')+'"'+(clickable?' data-action="goal"':'')+' style="padding:20px;display:grid;grid-template-columns:1.1fr 1.4fr;gap:22px'+(clickable?';cursor:pointer':'')+'">'
      +'<div style="display:flex;flex-direction:column;justify-content:space-between">'
        +'<div><div style="display:flex;justify-content:space-between;align-items:center"><span style="display:inline-flex;align-items:center;gap:8px;color:var(--warm);font-size:12px;font-weight:600">'+ic("flag",15)+' RACE GOAL</span>'+(clickable?'<span style="display:inline-flex;align-items:center;gap:4px;font-size:11px;color:var(--muted)">'+ic("maximize-2",12)+' tap to explore</span>':'')+'</div>'
        +'<h2 style="margin:8px 0 2px;font-size:22px;font-weight:600;color:var(--text)">'+esc(RACE.name)+'</h2>'
        +'<span style="color:var(--muted);font-size:13px">'+esc(RACE.event)+' · '+shortDate(RACE.date)+' '+RACE.date.getFullYear()+' · target '+esc(RACE.goal)+'</span></div>'
        +'<div style="display:flex;gap:24px;margin-top:16px">'+stat(daysToRace(),"days out")+stat(hms(proj),"projected",onTrack?"var(--good)":"var(--warn)")+stat((onTrack?"+":"−")+hms(Math.abs(margin)),"vs goal",onTrack?"var(--good)":"var(--warn)")+'</div>'
        +'<div class="chip" style="margin-top:16px;align-self:flex-start;background:rgba(100,224,163,0.12);color:var(--good);border:1px solid rgba(100,224,163,0.3)">'+ic("check-circle-2",14)+' '+(onTrack?"On track for "+esc(RACE.goal)+" — swim is the lever":"Behind goal — hold the build")+'</div>'
      +'</div>'
      +'<div><span style="font-size:11.5px;color:var(--muted)">Target vs projected splits — swim · T1 · bike · T2 · run</span><div style="margin-top:10px">'+splitBreakdown()+'</div></div>'
    +'</div>';
  }
  function stat(big,label,accent){ return '<div><div class="num" style="font-size:26px;font-weight:600;color:'+(accent||"var(--text)")+';line-height:1">'+big+'</div><div style="font-size:11px;color:var(--muted);margin-top:4px">'+label+'</div></div>'; }

  function injuryCard(){
    return '<div class="pcard" style="padding:18px">'+cardHead("shield-alert","Injury risk","Load-based flags — not medical advice")
      +'<div style="margin:10px 0 14px"><span class="chip" style="background:rgba(100,224,163,0.12);color:var(--good);border:1px solid rgba(100,224,163,0.3)">'+ic("shield-alert",13)+' Overall: Low \u00b7 1 watch item</span></div>'
      +'<div class="gridM">'+INJURY.flags.map(f=>'<div class="pcard" style="padding:13px;background:var(--panel2)"><div style="font-size:11.5px;color:var(--muted)">'+f.label+'</div><div style="margin:4px 0"><span class="num" style="font-size:20px;font-weight:600;color:'+(f.tone==="warn"?"var(--warn)":"var(--good)")+'">'+f.value+'</span></div><div style="font-size:11.5px;color:var(--dim)">'+f.note+'</div></div>').join("")+'</div></div>';
  }

  /* ------------------------------- views --------------------------------- */
  function dashboardView(){
    return '<div class="stack">'
      +goalHero(true)
      +section("Scores","Wrapping Garmin native metrics",'<div class="grid4">'+SCORES.map(scoreCard).join("")+'</div>')
      +section("Swim · bike · run","Your three disciplines at a glance",metricGrid(["css","ftp","threshold","vo2"]))
      +section("Recovery & readiness","HRV, sleep, resting HR and Body Battery",metricGrid(["hrv","sleep","rhr","battery"]))
    +'</div>';
  }
  function performanceView(){
    const traj='<div class="pcard" style="padding:18px">'+cardHead("trending-down","Projected finish across the block","Lower is faster · band = confidence range")+'<div style="height:200px;margin-top:10px">'+trajectoryChart()+'</div></div>';
    return '<div class="stack">'+goalHero(true)+traj
      +section("Fitness","Engine metrics across all three sports",metricGrid(["vo2","load","css","ftp","threshold"]))
      +section("Weekly volume","Distance and time by sport",metricGrid(["swimdist","bikedist","rundist","wtime"]))+'</div>';
  }
  function recoveryView(){
    return '<div class="stack">'+section("Recovery metrics","HRV, sleep, resting HR and Body Battery drive readiness",metricGrid(["hrv","sleep","rhr","battery","weight"]))+injuryCard()+'</div>';
  }
  function disciplineCard(title,icon,color,keys,note){
    return '<div class="pcard" style="padding:18px;border-top:3px solid '+color+'">'+cardHead(icon,title,note)
      +'<div class="gridM" style="grid-template-columns:repeat(2,1fr);margin-top:12px">'+keys.map(k=>metricCard(byKey(k))).join("")+'</div></div>';
  }
  function disciplinesView(){
    const swim=disciplineCard("Swim","droplets","var(--cool)",["css","swimdist"],"Your limiter — 2 technique swims now, 3 from week 9");
    const bike=disciplineCard("Bike","bike","var(--bike)",["ftp","bikedist"],"Biggest aerobic engine · brick-focused");
    const run=disciplineCard("Run","footprints","var(--coral)",["threshold","rundist"],"Durability + cramp-proofing off the bike");
    const mix='<div class="pcard" style="padding:18px">'+cardHead("activity","Training time by sport","Last 28 days")
      +'<div style="display:flex;align-items:center;gap:18px;margin-top:8px"><div style="width:150px;height:150px">'+pieChart(SPORT_MIX)+'</div><div style="flex:1">'
      +SPORT_MIX.map(e=>'<div style="display:flex;align-items:center;gap:8px;margin-bottom:9px;font-size:12.5px"><span style="width:9px;height:9px;border-radius:9px;background:'+e.color+'"></span><span style="color:var(--dim);flex:1">'+e.name+'</span><span style="color:var(--text);font-weight:600">'+e.value+'%</span></div>').join("")+'</div></div></div>';
    const sc=(sp)=> sp==="swim"?"var(--cool)":sp==="bike"?"var(--bike)":sp==="run"?"var(--coral)":"var(--warm)";
    const table='<div class="pcard tbl-card" style="padding:4px"><table><thead><tr>'+["Date","Sport","Session","Detail","Key","HR"].map(h=>'<th>'+h+'</th>').join("")+'</tr></thead><tbody>'
      +SESSIONS.map(r=>'<tr><td style="color:var(--dim)">'+r.date+'</td><td style="color:'+sc(r.sport)+';font-weight:600;text-transform:capitalize">'+r.sport+'</td><td style="color:var(--text);font-weight:500">'+r.type+'</td><td class="num" style="color:var(--dim)">'+r.detail+'</td><td class="num" style="color:var(--text)">'+r.metric+'</td><td class="num" style="color:var(--dim)">'+(r.hr?r.hr:"—")+'</td></tr>').join("")+'</tbody></table></div>';
    return '<div class="stack"><div class="agent-grid">'+swim+bike+run+'</div>'+mix+section("Recent sessions","All sports, newest first",table)+'</div>';
  }
  function strengthView(){
    const editor='<div class="pcard" style="padding:18px">'+cardHead("pencil","Enter or override your 1RM","Type a tested max, or estimate from a working set (Epley). Saved values are tagged manual.")
      +'<div style="margin-top:6px">'+["bench","squat","deadlift"].map(oneRMRow).join("")+'</div>'
      +'<p style="font-size:10.5px;color:var(--muted);margin-top:12px;line-height:1.45">A manual value overrides the Garmin-estimated 1RM until you log a heavier set, and updates the 1RM cards here and on your Dashboard.</p></div>';
    const capture='<div class="pcard" style="padding:18px">'+cardHead("dumbbell","Session capture","Exercises & weights read from Garmin — edit or backfill manually",'<button class="btn-ghost" data-action="session" data-id="push-demo">'+ic("line-chart",13)+' View last Push session</button>')
      +'<p style="font-size:12.5px;color:var(--dim);line-height:1.5;margin-top:12px;margin-bottom:0">Log your Push / Pull / Legs sessions with the Garmin Strength activity and PerformanceOS pulls every exercise, set, rep and weight — then estimates 1RM from your top sets. Prefer to set it yourself? Enter a tested max directly in the panel above.</p></div>';
    return '<div class="stack">'+section("One-rep max","Estimated from your Garmin sets — or enter your own tested max below",metricGrid(["bench","squat","deadlift"]))+editor+capture+'</div>';
  }
  function oneRMRow(lift){
    const labels={bench:"Bench Press",squat:"Back Squat",deadlift:"Deadlift"}; const d=state.oneRM[lift];
    return '<div style="padding:12px 0;border-bottom:1px solid var(--line)" data-lift="'+lift+'">'
      +'<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span style="display:inline-flex;align-items:center;gap:8px;min-width:150px;font-size:13px;font-weight:600;color:var(--text)">'+ic("dumbbell",15)+' '+labels[lift]+'</span>'
      +'<span class="num" style="font-size:18px;font-weight:600;color:var(--text)">'+d.v+' kg</span>'
      +'<span class="srcbadge '+(d.src==="manual"?"src-manual":"src-garmin")+'">'+(d.src==="manual"?"manual":"est.")+' \u00b7 '+d.date+'</span></div>'
      +'<div style="display:flex;align-items:center;gap:8px;margin-top:10px;flex-wrap:wrap">'
      +'<span style="font-size:11.5px;color:var(--muted)">Tested 1RM</span>'
      +'<input class="inp num rm-tested" style="width:72px" value="'+d.v+'"/><span style="font-size:11.5px;color:var(--muted)">kg</span>'
      +'<button class="btn-primary" data-action="save-1rm" data-lift="'+lift+'">Save 1RM</button>'
      +'<span style="font-size:11px;color:var(--muted);margin:0 2px">or estimate from a set</span>'
      +'<input class="inp num rm-w" style="width:58px" placeholder="kg"/><span style="color:var(--muted)">\u00d7</span><input class="inp num rm-r" style="width:54px" placeholder="reps"/>'
      +'<button class="btn-ghost" data-action="est-1rm" data-lift="'+lift+'">Estimate & save</button></div></div>';
  }
  function phaseColor(ph){ return ph==="Race"?"var(--good)":ph==="Peak"?"var(--coral)":ph==="Benchmark"?"var(--bike)":(ph==="Recovery"||ph==="Taper")?"var(--cool)":"var(--warm)"; }
  function phaseTimeline(){
    const blockSpan=PHASES.length+" weeks \u00b7 "+shortDate(BLOCK_START)+" \u2192 "+shortDate(addDays(BLOCK_START,(PHASES.length-1)*7+6))+" \u00b7 tap a week to view it";
    return '<div class="pcard" style="padding:18px">'+cardHead("compass","Training block",blockSpan)
      +'<div class="phases">'+PHASES.map((p,i)=>{ const n=i+1,active=n===state.week,isCur=n===CURRENT_WEEK,done=n<CURRENT_WEEK,color=phaseColor(p.phase);
        return '<button class="phase'+(active?' phase-on':'')+'" data-action="jump-week" data-week="'+n+'" style="opacity:'+(done&&!active?0.55:1)+'"><div class="phase-dot" style="background:'+((active||isCur)?color:"var(--track)")+';box-shadow:'+(isCur?'0 0 0 4px '+color+'30':'none')+'"></div><div style="font-size:11px;font-weight:700;color:'+(active?"var(--text)":"var(--muted)")+'">'+p.wk+'</div><div style="font-size:9px;color:var(--muted)">'+p.date+'</div><div class="phase-tag" style="color:'+color+';border-color:'+color+'44">'+p.phase+'</div><div style="font-size:8.5px;color:var(--muted);margin-top:4px;line-height:1.25">'+p.quality+'</div></button>';
      }).join("")+'</div></div>';
  }
  function sessionCard(s, day){
    const meta=SPORT[s.kind]||{icon:"dumbbell",color:"var(--str)"};
    const sIcon=s.status==="done"?"check-circle-2":s.status==="today"?"radio":s.status==="moved"?"arrow-right-left":"circle";
    const sColor=s.status==="done"?"var(--good)":s.status==="today"?"var(--warm)":s.status==="moved"?"var(--bike)":"var(--muted)";
    const movable=s.comp!=="none"&&s.kind!=="rest";
    let sel="";
    if(movable){ sel='<div style="margin-top:8px;display:flex;align-items:center;gap:6px">'+ic("arrow-right-left",11)+'<select class="daysel" data-action="move" data-day="'+day+'" data-id="'+s.id+'">'+DAYS.map(dd=>'<option value="'+dd+'"'+(dd===day?' selected':'')+'>'+dd+'</option>').join("")+'</select></div>'; }
    return '<div class="scard'+(s.status==="today"?' scard-today':'')+'" style="border-left:3px solid '+meta.color+'">'
      +'<div style="display:flex;align-items:flex-start;gap:9px">'+ic(sIcon,15)+'<div style="flex:1;min-width:0">'
      +'<button class="slink" data-action="session" data-id="'+s.id+'">'+ic(meta.icon,13)+'<span style="font-weight:600;font-size:12.5px">'+s.title+'</span>'+(s.keystone?'<span class="kbadge">key</span>':'')+'</button>'
      +'<div style="font-size:11px;color:var(--dim);margin-top:3px">'+s.target+'</div>'
      +(s.status==="moved"?'<div style="font-size:10.5px;color:var(--bike);margin-top:3px">moved from '+s.movedFrom+'</div>':'')
      +'</div></div>'+sel+'</div>';
  }
  function weekBoard(week){
    return '<div class="board">'+DAYS.map(d=>'<div class="col"><div class="colhead"><span style="font-weight:700;font-size:12px;color:var(--text)">'+d+'</span><span style="font-size:10px;color:var(--muted)">'+week[d].date+'</span></div>'+(week[d].sessions.length?week[d].sessions.map(s=>sessionCard(s,d)).join(""):'<div class="empty">open</div>')+'</div>').join("")+'</div>';
  }
  function todayHero(){
    const now=new Date(); const di=(now.getDay()+6)%7; const dname=DAYS[di];
    const wk=state.schedule[CURRENT_WEEK]||state.schedule[state.week];
    const sess=(wk&&wk[dname]&&wk[dname].sessions)||[];
    const phase=(PHASES[CURRENT_WEEK-1]||{}).phase||"";
    const full={Mon:"Monday",Tue:"Tuesday",Wed:"Wednesday",Thu:"Thursday",Fri:"Friday",Sat:"Saturday",Sun:"Sunday"}[dname]||dname;
    const real=sess.filter(s=>s.kind!=="rest");
    const headline=real.length?real.map(s=>s.title).join("  +  "):"Rest day — recover and reset";
    const sub=real.length?("Today's work for Week "+CURRENT_WEEK+" ("+esc(phase)+"): "+real.map(s=>esc(s.target)).join(" · ")):"Nothing scheduled — take the full rest. It is part of the plan.";
    const chips=(sess.length?sess:[{kind:"rest",title:"Full rest"}]).map(s=>{ const m=SPORT[s.kind]||{icon:"dot"}; return '<span class="chip">'+ic(m.icon,13)+' '+esc(s.title)+'</span>'; }).join("");
    return '<div class="pcard" style="padding:20px;border-left:3px solid var(--cool)"><span style="display:inline-flex;align-items:center;gap:8px;color:var(--cool);font-size:12px;font-weight:600">'+ic("sunrise",15)+' TODAY · '+full.toUpperCase()+' · WEEK '+CURRENT_WEEK+'</span>'
      +'<h2 style="margin:8px 0 6px;font-size:19px;font-weight:600;color:var(--text)">'+esc(headline)+'</h2>'
      +'<p style="margin:0;color:var(--dim);font-size:13.5px;line-height:1.55;max-width:760px">'+sub+'</p>'
      +'<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">'+chips+'</div></div>';
  }
  function coachingView(){
    const week=state.schedule[state.week], phase=PHASES[state.week-1], warns=guardrails(week);
    const today=todayHero();
    const nav='<div class="pcard" style="padding:18px"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px"><div style="display:flex;align-items:center;gap:12px">'
      +'<button class="iconbtn" data-action="week-prev"'+(state.week<=1?' disabled':'')+'>'+ic("chevron-left",16)+'</button>'
      +'<div><span style="display:inline-flex;align-items:center;gap:8px;color:var(--text);font-weight:600;font-size:14px">'+ic("calendar",16)+' Week '+state.week+' \u00b7 '+phase.phase+(state.week===CURRENT_WEEK?' <span class="chip" style="padding:3px 8px;font-size:10px;background:rgba(242,165,75,0.12);color:var(--warm);border:1px solid rgba(242,165,75,0.3)">this week</span>':'')+'</span><div style="font-size:11.5px;color:var(--muted);margin-top:3px">'+WEEK_RANGE(state.week)+' \u00b7 move any session, the plan stays intact</div></div>'
      +'<button class="iconbtn" data-action="week-next"'+(state.week>=PHASES.length?' disabled':'')+'>'+ic("chevron-right",16)+'</button></div>'
      +'<span class="chip">'+ic("info",12)+' Matches by session, not day</span></div>'
      +warns.map(w=>'<div class="warn">'+ic("alert-triangle",14)+' '+w+'</div>').join("")
      +weekBoard(week)+'</div>';
    const exec='<div class="pcard" style="padding:18px">'+cardHead("target","Execution score","How well you\'re running the plan")+'<div style="display:flex;align-items:center;gap:20px;margin-top:12px">'+ringSVG(EXECUTION.score)+'<div style="flex:1">'
      +EXECUTION.parts.map(p=>'<div style="margin-bottom:9px"><div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px"><span style="color:var(--dim)">'+p[0]+'</span><span style="color:var(--text);font-weight:600">'+p[1]+'</span></div><div style="height:4px;background:var(--track);border-radius:4px"><div style="width:'+p[1]+'%;height:100%;background:'+(p[1]<82?"var(--warn)":"var(--cool)")+';border-radius:4px"></div></div></div>').join("")
      +'</div></div></div>';
    const agents=section("AI coaching agents","Each read cites live data \u00b7 6 active",'<div class="agent-grid">'+AGENTS.map(a=>{ const tone=a.tone==="ok"?"var(--good)":a.tone==="warn"?"var(--warn)":"var(--muted)";
      return '<div class="pcard" style="padding:15px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><span style="display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:var(--text)">'+ic(a.icon,15)+' '+a.name+'</span><span style="width:7px;height:7px;border-radius:7px;background:'+tone+'"></span></div><p style="margin:0;font-size:12.5px;color:var(--dim);line-height:1.5">'+a.out+'</p><div style="margin-top:9px;font-size:10.5px;color:var(--muted)">'+a.ts+' \u00b7 Garmin MCP</div></div>';
    }).join("")+'</div>');
    const rules=[["heart-pulse","Easy work is HR-governed","Easy runs graded on HR 140\u2013155, rides on 135\u2013150 — not pace. The Easy Day Audit flags drift into Z3."],["shield-alert","Shin-pain substitution","Log shin pain over 3/10 and the coach swaps the quality run for a Zone 2 ride, resuming once it settles."],["dumbbell","Strength tapers itself","Leg volume scales down through the taper while watching soreness, so lifting never blunts race legs."],["target","Benchmarks recalibrate","Your Week 14 5k time trial is hard calibration — it tightens the sub-60 projection more than any easy run."],["arrow-right-left","Move days freely","Shift any session and the plan stays intact; the coach re-checks 48h spacing between hard efforts."],["brain","Changes show their reasoning","Every adjustment cites the data behind it — completion, pace, HR, HRV, Body Battery, shin-pain input."]];
    const adaptation='<div class="pcard" style="padding:18px">'+cardHead("brain","How PerformanceOS adapts your plan","Rules lifted from your coaching notes — now transparent")+'<div class="rulegrid">'+rules.map(r=>'<div class="rule">'+ic(r[0],16)+'<div><div style="font-size:12.5px;font-weight:600;color:var(--text)">'+r[1]+'</div><div style="font-size:11.5px;color:var(--dim);margin-top:3px;line-height:1.45">'+r[2]+'</div></div></div>').join("")+'</div></div>';
    return '<div class="stack">'+today+phaseTimeline()+nav+'<div class="coach-grid">'+exec+injuryCard()+'</div>'+agents+adaptation+'</div>';
  }
  function goalsView(){
    const proj=splitSum("projSec");
    const tbl='<div class="pcard tbl-card" style="padding:4px"><table><thead><tr>'+["Goal","Discipline","Target","Date","Status"].map(h=>'<th>'+h+'</th>').join("")+'</tr></thead><tbody><tr><td style="color:var(--text);font-weight:600">'+esc(RACE.name)+'</td><td style="color:var(--dim)">'+esc(RACE.event)+'</td><td class="num" style="color:var(--dim)">'+esc(RACE.goal)+'</td><td style="color:var(--dim)">'+shortDate(RACE.date)+' '+RACE.date.getFullYear()+'</td><td><span class="chip" style="background:rgba(100,224,163,0.12);color:var(--good);border:1px solid rgba(100,224,163,0.3)">Active · A race</span></td></tr></tbody></table></div>';
    const splits='<div class="pcard" style="padding:18px">'+cardHead("flag","Split targets","How "+esc(RACE.goal)+" breaks down · projected "+hms(splitSum("projSec")))+'<div style="margin-top:12px">'+splitBreakdown()+'</div></div>';
    const next='<div class="pcard" style="padding:18px;border-style:dashed">'+cardHead("sparkles","Goal system — next build","Create races or performance targets")+'<p style="font-size:12.5px;color:var(--dim);line-height:1.5;margin-top:12px;margin-bottom:0">New goals get their own baseline snapshot and adaptive dashboard. Races here can sync to Garmin as calendar events; the dashboard re-anchors to whichever goal is active.</p></div>';
    return '<div class="stack">'+goalHero(true)+section("Split targets","Where the race is won and lost",splits)+section("All goals","",tbl)+next+'</div>';
  }
  function reportsView(){
    const parts=[["Prior week","Base week done — 2 technique swims, 2 rides, 3 runs and the Saturday brick. Swim CSS holding; the brick run came off the bike controlled."],["Recovery","HRV in the normal band all week, RHR steady at 48. Sleep averaged 7h15 — no accumulated debt into the next block."],["Readiness","Training Readiness green most mornings, Body Battery recharging overnight. Cleared for a full quality week across all three sports."],["Injury risk","Low. Acute:chronic 1.12, monotony 1.4. Watching run intensity on easy days to protect the shins."]];
    const grid='<div class="report-grid">'+parts.map(p=>'<div><div class="rlabel">'+p[0]+'</div><p class="rbody">'+p[1]+'</p></div>').join("")
      +'<div style="grid-column:1 / -1"><div class="rlabel">The week ahead</div><p class="rbody">Hold the Base week as written: Saturday brick (ride + run off bike, T1→T2), Sunday full rest. Keep easy runs by HR and the two swims technique-focused — the 3rd swim comes in at week 9.</p></div></div>';
    const review='<div class="pcard" style="padding:20px">'+cardHead("brain","Weekly Review","Runs automatically every Monday 6am",'<span class="chip">'+ic("radio",12)+' Auto-generated</span>')+grid+'</div>';
    const more='<div class="pcard" style="padding:18px;border-style:dashed">'+cardHead("file-text","More reports — next build","Weekly, block-end and race-readiness summaries")+'<p style="font-size:12.5px;color:var(--dim);line-height:1.5;margin-top:12px;margin-bottom:0">Exportable weekly and block reviews, a pre-race readiness report in race week, and a post-race split analysis against your pacing plan.</p></div>';
    return '<div class="stack">'+review+more+'</div>';
  }

  /* --------------------------- prenatal dashboard ------------------------ */
  // Warning signs to STOP exercising and seek care (aligned with ACOG guidance).
  const PRENATAL_WARNING_SIGNS = [
    "Vaginal bleeding","Regular painful contractions","Fluid leaking from the vagina",
    "Chest pain","Shortness of breath before exertion","Dizziness or feeling faint",
    "Headache","Calf pain or swelling","Muscle weakness affecting balance","Decreased fetal movement"
  ];
  // Single source of truth for the prenatal "not medical advice" wording. Reused
  // by BOTH the top-of-view disclaimer card and the always-visible page footer so
  // the two can never drift apart.
  const PRENATAL_DISCLAIMER_TITLE = "Not medical advice";
  const PRENATAL_DISCLAIMER_HTML =
    'This dashboard supports — it does not replace — your doctor, OB/GYN or midwife.'
    +' In pregnancy: get <b style="color:var(--text)">provider clearance before exercising</b>,'
    +' go by <b style="color:var(--text)">how you feel</b> (talk-test / effort, never pace or PBs),'
    +' and <b style="color:var(--text)">stop and seek care</b> if any warning sign appears.';
  function prenatalDisclaimer(){
    return '<div class="pcard" style="padding:16px;border-color:rgba(242,184,92,0.4);background:linear-gradient(90deg,rgba(242,184,92,0.10),rgba(242,184,92,0.02))">'
      +'<div style="display:flex;gap:10px;align-items:flex-start">'+ic("shield-alert",18)
      +'<div><div style="font-weight:700;font-size:13px;color:var(--warn)">'+PRENATAL_DISCLAIMER_TITLE+'</div>'
      +'<p style="margin:5px 0 0;font-size:12.5px;color:var(--dim);line-height:1.55">'+PRENATAL_DISCLAIMER_HTML+'</p></div></div></div>';
  }
  // Small, always-visible footer shown on EVERY prenatal view (see shell()).
  // Sourced from the same not-medical-advice string as the disclaimer card above.
  function prenatalFooter(){
    return '<footer class="prenatal-foot">'+ic("shield-alert",13)
      +'<span><b>'+PRENATAL_DISCLAIMER_TITLE+'.</b> '+PRENATAL_DISCLAIMER_HTML+'</span></footer>';
  }
  function prenatalStatusCard(){
    const p=state.pregnancy||{};
    const cleared=p.clearedByProvider===true;
    const suspected=p.status==="suspected";
    const tone=cleared?"var(--good)":"var(--warn)";
    const bg=cleared?"rgba(100,224,163,0.10)":"rgba(242,184,92,0.10)";
    const stage=p.trimester?("Trimester "+p.trimester):(p.status?p.status:"stage to confirm");
    let msg;
    if(suspected) msg="Pregnancy suspected. Confirm with a test and your provider before starting or changing training. Until then keep movement gentle and optional.";
    else if(!cleared) msg="Not yet cleared by a provider. The plan stays gentle and will not progress until you confirm clearance with your OB/GYN or midwife.";
    else msg="Provider-cleared. The plan can adapt with your stage — always defer to how you feel and your provider.";
    return '<div class="pcard" style="padding:18px;border-left:3px solid '+tone+';background:'+bg+'">'
      +cardHead(cleared?"check-circle-2":"clock", "Provider clearance", "Status: "+esc(stage))
      +'<p style="margin:10px 0 0;font-size:13px;color:var(--dim);line-height:1.55">'+msg+'</p></div>';
  }
  function prenatalWarningCard(){
    return '<div class="pcard" style="padding:18px;border-color:rgba(242,104,94,0.35)">'
      +cardHead("alert-triangle","Stop &amp; seek care if you notice","Escalate to your provider — never to this app")
      +'<div class="gridM" style="margin-top:12px">'+PRENATAL_WARNING_SIGNS.map(w=>'<div style="display:flex;gap:8px;align-items:flex-start;font-size:12.5px;color:var(--dim)"><span style="color:var(--bad);flex-shrink:0">'+ic("circle-alert",13)+'</span>'+w+'</div>').join("")+'</div></div>';
  }
  function prenatalWeekNav(){
    const total=Object.keys(state.schedule).length;
    return '<div class="pcard" style="padding:16px"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px"><div style="display:flex;align-items:center;gap:12px">'
      +'<button class="iconbtn" data-action="week-prev"'+(state.week<=1?' disabled':'')+'>'+ic("chevron-left",16)+'</button>'
      +'<div><span style="display:inline-flex;align-items:center;gap:8px;color:var(--text);font-weight:600;font-size:14px">'+ic("calendar",16)+' Week '+state.week+'</span><div style="font-size:11.5px;color:var(--muted);margin-top:3px">'+WEEK_RANGE(state.week)+' · move any session — go by feel</div></div>'
      +'<button class="iconbtn" data-action="week-next"'+(state.week>=total?' disabled':'')+'>'+ic("chevron-right",16)+'</button></div>'
      +'<span class="chip">'+ic("heart-handshake",12)+' Effort by talk-test, not pace</span></div>'
      +weekBoard(state.schedule[state.week])+'</div>';
  }
  function prenatalDashboard(){
    return '<div class="stack">'+prenatalDisclaimer()+prenatalStatusCard()
      +section("Recovery &amp; readiness","What matters most right now — rest, HRV and sleep",metricGrid(["hrv","sleep","rhr","battery"]))
      +prenatalWarningCard()
      +section("This week","Gentle movement, adjusted to how you feel",prenatalWeekNav())+'</div>';
  }
  function prenatalRecoveryView(){
    return '<div class="stack">'+prenatalDisclaimer()
      +section("Recovery metrics","HRV, sleep, resting HR and Body Battery — your readiness signals",metricGrid(["hrv","sleep","rhr","battery","weight"]))
      +'<div class="pcard" style="padding:18px">'+cardHead("heart-handshake","Reading these in pregnancy","Guidance, not diagnosis")
      +'<p style="margin:10px 0 0;font-size:13px;color:var(--dim);line-height:1.55">Resting HR naturally rises and HRV often drifts down through pregnancy — trends matter more than absolute numbers, and they are not a reason to push. Prioritise sleep and rest, keep sessions conversational, and take extra recovery whenever you need it. Share anything that concerns you with your provider.</p></div></div>';
  }
  function prenatalPlanView(){
    return '<div class="stack">'+prenatalDisclaimer()
      +section("Your plan","Gentle by design — nothing progresses without provider clearance",prenatalWeekNav())+'</div>';
  }

  /* ------------------------------- modals -------------------------------- */
  function buildCoach(m, st){
    const p=Math.abs(st.pct).toFixed(1);
    if(m.neutralCopy) return "Body mass has held within about 1 kg across the window ("+m.value+" kg now). Tracked as context for load and pace — no target attached.";
    if(m.key==="load") return "Acute load sits at "+m.value+" with an acute:chronic ratio of 1.12 — inside the 0.8\u20131.3 band where fitness builds without a spike in injury risk. Keep the ramp gradual.";
    if(m.polarity==="down"&&st.improved) return "Down "+p+"% over the window, which is the right direction — faster/lower is better here. This trend is what carries you under 60:00. Protect it with consistent easy days.";
    if(m.polarity==="down"&&!st.improved) return "Up "+p+"% over the window — the wrong direction for this metric. Worth watching; check easy days stay easy and sleep holds.";
    if(st.improved) return "Up "+p+"% over the window and trending the right way. Exactly the adaptation the block is built to produce — stay the course.";
    return "Down "+p+"% over the window. A dip isn't alarming on its own, but if it persists, ease the load and prioritise recovery.";
  }
  function metricModal(key, win){
    const m=effMetric(byKey(key)); const weekly=!!m.gen.weekly; const total=weekly?52:365;
    const full=genSeries(Object.assign({n:total},m.gen));
    const count=weekly?Math.max(3,Math.round(win/7)):win;
    const slice=full.slice(-count); const vals=slice.map(d=>d.value);
    const avgW=weekly?4:Math.max(3,Math.round(count/8)); const avg=rolling(vals,avgW);
    const reg=regression(vals); const first=vals[0], last=vals[vals.length-1];
    const pct=first?((last-first)/Math.abs(first))*100:0;
    const improved=m.polarity==="neutral"?null:(m.polarity==="down"?last<first:last>first);
    const rows=slice.map((d,i)=>({label:shortDate(d.date),value:vals[i],avg:avg[i],trend:+(reg.intercept+reg.slope*i).toFixed(2)}));
    const fmtY=(v)=> m.isTime?mmss(v):(m.fmt?m.fmt(v):round2(v));
    const chart=m.chart==="bar"?barChart(rows,{fmtY:fmtY,avg:true}):lineChart(rows,{fmtY:fmtY,avg:true,trend:true});
    const dir=improved==null?"flat":(improved?"up":"down");
    const dirColor=dir==="up"?"var(--good)":dir==="down"?"var(--bad)":"var(--muted)";
    const dirIcon=dir==="up"?"trending-up":dir==="down"?"trending-down":"minus";
    const pctTxt=(pct>0?"+":"")+pct.toFixed(1)+"%";
    const wins=[7,30,90,365];
    return '<div class="modal">'
      +'<div style="display:flex;justify-content:space-between;align-items:flex-start"><div>'
      +'<div style="display:inline-flex;align-items:center;gap:9px;color:var(--text)">'+ic(m.icon,18)+'<h3 style="margin:0;font-size:17px;font-weight:600">'+m.label+'</h3>'+(m.badge?'<em class="badge" style="font-style:normal">'+m.badge+'</em>':'')+'</div>'
      +'<div style="display:flex;align-items:baseline;gap:10px;margin-top:8px"><span class="num" style="font-size:30px;font-weight:600;color:var(--text)">'+m.value+'</span><span style="color:var(--muted);font-size:13px">'+m.unit+'</span>'
      +(improved==null?'<span style="color:var(--muted);font-size:12px">'+pctTxt+' over window</span>':'<span style="color:'+dirColor+';display:inline-flex;align-items:center;gap:4px;font-weight:600;font-size:12px">'+ic(dirIcon,14)+' '+pctTxt+' \u00b7 '+(improved?"improving":"declining")+'</span>')
      +'</div></div><button class="iconbtn" data-action="close">'+ic("x",18)+'</button></div>'
      +'<div style="display:flex;gap:6px;margin:14px 0 10px">'+wins.map(w=>'<button class="seg'+(w===win?' segOn':'')+'" data-action="win" data-win="'+w+'">'+w+'d</button>').join("")+'</div>'
      +'<div style="height:230px">'+chart+'</div>'
      +'<div style="display:flex;gap:16px;margin:6px 2px 14px;font-size:11px;color:var(--muted)"><span class="legend"><span style="width:14px;border-top:2px solid var(--warm)"></span>Value</span><span class="legend"><span style="width:14px;border-top:2px solid var(--cool)"></span>Rolling avg</span><span class="legend"><span style="width:14px;border-top:2px dashed var(--muted)"></span>Trend</span></div>'
      +'<div class="coachbox"><span style="display:inline-flex;align-items:center;gap:7px;color:var(--warm);font-weight:600;font-size:12.5px">'+ic("compass",15)+' Coaching read</span><p style="margin:7px 0 0;color:var(--dim);font-size:13px;line-height:1.5">'+buildCoach(m,{pct:pct,improved:improved})+'</p><div style="margin-top:9px;font-size:10.5px;color:var(--muted);display:flex;gap:14px"><span>Source \u00b7 Garmin'+(m.badge==="est."?" (est. from logged sets)":"")+'</span><span>Synced \u00b7 2h ago</span><span>Confidence \u00b7 '+(m.badge==="est."?"Medium":"High")+'</span></div></div></div>';
  }
  function scoreModal(key){
    const s=SCORES.find(x=>x.key===key); const accent=s.accent==="warm"?"var(--warm)":"var(--cool)";
    return '<div class="modal" style="max-width:460px"><div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0;font-size:17px;font-weight:600">'+s.label+' Score</h3><button class="iconbtn" data-action="close">'+ic("x",18)+'</button></div>'
      +'<div style="display:flex;align-items:baseline;gap:8px;margin:12px 0"><span class="num" style="font-size:40px;font-weight:600;color:'+accent+'">'+s.value+'</span><span style="color:var(--muted)">/100 \u00b7 '+s.src+'</span></div>'
      +'<p style="color:var(--dim);font-size:13px;line-height:1.5;margin-top:0">'+s.note+'</p>'
      +'<div style="margin-top:10px;border-top:1px solid var(--line);padding-top:12px"><span style="font-size:11.5px;color:var(--muted);text-transform:uppercase;letter-spacing:.6px">Wrapping Garmin native — inputs</span>'
      +s.inputs.map(kv=>'<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line);font-size:13px"><span style="color:var(--dim)">'+kv[0]+'</span><span style="color:var(--text);font-weight:600">'+kv[1]+'</span></div>').join("")+'</div>'
      +'<p style="font-size:11px;color:var(--muted);margin-top:12px">For now this reads Garmin\'s own metric and adds a coaching layer. A custom composite is on the roadmap.</p></div>';
  }
  function goalModal(){
    const proj=splitSum("projSec"), tgt=splitSum("targetSec");
    return '<div class="modal" style="max-width:760px"><div style="display:flex;justify-content:space-between;align-items:flex-start"><div>'
      +'<span style="display:inline-flex;align-items:center;gap:8px;color:var(--warm);font-size:12px;font-weight:600">'+ic("flag",15)+' RACE GOAL · THE SPLITS</span>'
      +'<h3 style="margin:8px 0 2px;font-size:18px;font-weight:600;color:var(--text)">'+esc(RACE.name)+' — '+esc(RACE.goal)+'</h3>'
      +'<span style="font-size:12.5px;color:var(--muted)">'+daysToRace()+' days out · '+esc(RACE.event)+' · projected '+hms(proj)+'</span></div>'
      +'<button class="iconbtn" data-action="close">'+ic("x",18)+'</button></div>'
      +'<div style="margin-top:14px">'+splitBreakdown()+'</div>'
      +'<div style="height:190px;margin-top:14px">'+trajectoryChart()+'</div>'
      +'<div class="coachbox" style="margin-top:12px;font-size:12px;color:var(--dim);line-height:1.5">Projected finish <b style="color:var(--text)">'+hms(proj)+'</b> vs target <b style="color:var(--text)">'+hms(tgt)+'</b> and goal <b style="color:var(--good)">'+esc(RACE.goal)+'</b>. The swim is your biggest gap to target — the week-9 frequency bump is built to close it.</div></div>';
  }
  function findSession(id){
    if(id==="push-demo") return {kind:"push",title:"Strength \u00b7 Push (last session)",target:"Maintain \u00b7 low soreness",comp:"load"};
    for(let w=1;w<=PHASES.length;w++){ const wk=state.schedule[w]; if(!wk) continue; for(const d of DAYS){ const s=wk[d].sessions.find(x=>x.id===id); if(s) return s; } }
    return null;
  }
  function setPill(st){
    const w=st[0], r=st[1];
    const txt = w==="-" ? String(r) : w==="BW" ? "BW × "+r : w+"kg × "+r;
    return '<span class="setpill num">'+txt+'</span>';
  }
  function strengthDetail(s){
    const kind=(s&&s.kind) || "push";
    const block=STRENGTH_SETS[kind] || STRENGTH_SETS.push;
    const main=block.ex.find(e=>e.main) || block.ex[0];
    const top=main.sets[main.sets.length-1];
    const est=(typeof top[0]==="number") ? epley(top[0], top[1]) : null;
    const header = est!=null
      ? '<div class="coachbox" style="margin-top:12px;display:flex;align-items:center;gap:16px"><div><div style="font-size:11px;color:var(--muted)">'+block.liftName+' · est. 1RM (Epley)</div><div class="num" style="font-size:28px;font-weight:600;color:var(--text)">'+est+' <span style="font-size:13px;color:var(--muted)">kg</span></div></div><div style="font-size:11.5px;color:var(--dim);line-height:1.45">Based on a top set of <b style="color:var(--text)">'+top[0]+' kg × '+top[1]+'</b>. Log the session in Garmin and your 1RMs update on the Strength page.</div></div>'
      : '';
    return '<span class="chip" style="background:rgba(167,139,250,0.14);color:var(--str);border:1px solid rgba(167,139,250,0.35)">'+ic("dumbbell",12)+' '+block.label+' · prescribed session</span>'
      +header
      +'<div style="margin-top:14px">'+block.ex.map(ex=>'<div style="padding:10px 0;border-bottom:1px solid var(--line)"><div style="display:flex;justify-content:space-between;align-items:center"><span style="font-size:13px;font-weight:600;color:var(--text);display:inline-flex;align-items:center;gap:7px">'+ex.name+(ex.main?' <span class="kbadge">main lift</span>':'')+'</span></div><div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">'+ex.sets.map(setPill).join("")+'</div></div>').join("")+'</div>'
      +'<p style="font-size:10.5px;color:var(--muted);margin-top:12px;line-height:1.45">Weights are a starting guide — adjust to your level. Rest ~90s on the main lifts and keep 1–2 reps in reserve.</p>';
  }
  // Chip label for an authored-detail session, by kind.
  function woutLabel(kind){
    return ({swim:"Swim set",bike:"Bike session",quality:"Run \u00b7 quality",easy:"Run \u00b7 endurance",long:"Race day",brick:"Brick + transition"})[kind] || "Session";
  }
  // Structured endurance-session detail (swim / bike / brick) for the session modal.
  function renderWorkout(o){
    const chip='<span class="chip" style="background:rgba(79,209,197,0.12);color:var(--cool);border:1px solid rgba(79,209,197,0.3)">'+ic(o.icon||"activity",12)+' '+o.label+'</span>';
    const focus=o.focus?'<div class="coachbox" style="margin-top:12px"><span style="display:inline-flex;align-items:center;gap:7px;color:var(--warm);font-weight:600;font-size:12.5px">'+ic("compass",15)+' The point</span><p style="margin:7px 0 0;color:var(--dim);font-size:12.5px;line-height:1.5">'+o.focus+'</p></div>':'';
    const targets=o.targets?'<div style="margin-top:12px;display:flex;gap:8px;align-items:flex-start;font-size:12px;color:var(--dim);line-height:1.5">'+ic("target",14)+'<span><b style="color:var(--text)">Targets:</b> '+o.targets+'</span></div>':'';
    const secs=(o.sections||[]).map(sec=>'<div style="margin-top:14px"><div style="font-size:11px;text-transform:uppercase;letter-spacing:.6px;color:var(--warm);font-weight:700;margin-bottom:6px">'+sec.title+'</div>'+sec.steps.map(st=>'<div style="display:flex;gap:9px;padding:6px 0;border-bottom:1px solid var(--line)"><span style="color:var(--str);flex-shrink:0;margin-top:1px">'+ic("circle-dot",13)+'</span><div style="font-size:12.5px;color:var(--text);line-height:1.45"><b>'+st.do+'</b>'+(st.note?'<div style="color:var(--dim);font-size:11.5px;margin-top:2px">'+st.note+'</div>':'')+'</div></div>').join("")+'</div>').join("");
    const cues=(o.cues&&o.cues.length)?'<div class="pcard" style="margin-top:14px;padding:12px;background:var(--panel2)"><div style="font-size:11.5px;color:var(--warn);font-weight:600;display:inline-flex;align-items:center;gap:7px">'+ic("eye",13)+' Watch for</div><ul style="margin:8px 0 0;padding-left:18px;color:var(--dim);font-size:12px;line-height:1.6">'+o.cues.map(c=>'<li>'+c+'</li>').join("")+'</ul></div>':'';
    return chip+focus+targets+secs+cues;
  }
  function swimDetail(s){
    const t=((s.title||"")+" "+(s.target||"")).toLowerCase();
    let d;
    if(t.includes("css")||t.includes("endurance")){
      d={label:"Swim · endurance / CSS",
         focus:"Threshold swim fitness — hold your form and pace as the set bites.",
         targets:"CSS ≈ your threshold 100 m pace (~1:45–1:50/100m, from your Garmin swims). Even or negative splits.",
         sections:[
           {title:"Warm-up",steps:[{do:"300 m easy",note:"relaxed, build a feel for the water"},{do:"6 × 50 m build (easy→CSS), 15 s rest"}]},
           {title:"Pre-set",steps:[{do:"4 × 50 m drill (15 s rest)",note:"catch-up / scull — reinforce the catch before the main set"}]},
           {title:"Main set",steps:[{do:"5 × 100 m @ CSS (15–20 s rest)",note:"hit CSS pace each rep; the last two should match the first two"},{do:"200 m steady @ CSS + 5 s",note:"controlled and long — hold form when tired"}]},
           {title:"Cool-down",steps:[{do:"100 m easy"}]}],
         cues:["If anything, negative-split — finish faster than you start","Keep stroke length under fatigue; do not windmill to hit the pace","Sight forward every 6–9 strokes if you are building open-water skills","Streamline off every wall — free speed"]};
    } else if(t.includes("easy")||t.includes("shakeout")){
      d={label:"Swim · easy",
         focus:"Low-stress aerobic swim with a technique focus. Primes Saturday — not a workout.",
         targets:"Genuinely easy / conversational effort. No pace pressure.",
         sections:[
           {title:"Warm-up",steps:[{do:"200 m easy"}]},
           {title:"Main",steps:[{do:"600–800 m easy continuous",note:"relaxed, bilateral breathing, long stroke"},{do:"4 × 50 m drill mixed in",note:"pick one thing (e.g. the catch) and groove it"}]},
           {title:"Cool-down",steps:[{do:"100 m easy"}]}],
         cues:["Keep it truly easy — recovery, not training","One technique cue for the whole swim"]};
    } else {
      d={label:"Swim · technique",
         focus:"Skill before speed. Long, quiet strokes — this is where you claw back the most time.",
         targets:"Easy-smooth effort (around CSS + 10–15 s/100m). Breathe bilaterally, every 3 strokes.",
         sections:[
           {title:"Warm-up",steps:[{do:"200 m easy",note:"mix freestyle / kick / pull, shake out"}]},
           {title:"Drills — 4 rounds",steps:[{do:"4 × 50 m drill–swim (15 s rest)",note:"25 drill + 25 swim. Rotate: catch-up → single-arm → fingertip-drag → scull"}]},
           {title:"Main set",steps:[{do:"8 × 50 m form (15 s rest)",note:"long and smooth; count strokes per length and hold the count"},{do:"4 × 25 m build (full rest)",note:"accelerate to fast-but-relaxed — speed without tensing up"}]},
           {title:"Cool-down",steps:[{do:"100 m easy",note:"backstroke or easy free, long exhale"}]}],
         cues:["Catch early — fingertips down, press the water back (not down)","Exhale fully underwater; the inhale is quick and low to the shoulder","Count strokes/length and try to hold or lower it as you fatigue","Head still, eyes down — rotate from the hips"]};
    }
    d.icon="droplets";
    return renderWorkout(d);
  }
  function bikeDetail(s){
    const t=((s.title||"")+" "+(s.target||"")).toLowerCase();
    let d;
    if(t.includes("threshold")){
      d={label:"Bike · threshold intervals",
         focus:"Raise your sustainable power — the engine for the 40 km leg. Even efforts beat heroics.",
         targets:"Threshold = comfortably-hard, ~1-hour race effort. ~FTP 248 W (if you ride power) / HR 160–170. Cadence 90+.",
         sections:[
           {title:"Warm-up",steps:[{do:"15 min",note:"easy spin → 3 × 1 min builds to threshold, 1 min easy between"}]},
           {title:"Main set",steps:[{do:"4–5 × 6 min @ threshold (3 min easy between)",note:"hold steady power/HR across every rep; cadence 90+"}]},
           {title:"Cool-down",steps:[{do:"10 min easy"}]}],
         cues:["The first rep should feel almost too easy — even-paced wins","Hold cadence up; grinding a big gear just spikes fatigue","If power/HR drops more than ~5% on a rep, end the set — quality over quantity"]};
    } else if(t.includes("race effort")||t.includes("3×10")||t.includes("3x10")){
      d={label:"Bike · race-effort",
         focus:"Rehearse Olympic bike intensity in your race position. Strong, even, repeatable.",
         targets:"Just under threshold / RPE 7 / ~90–95% FTP. Hold aero. Remember the 10 km run after.",
         sections:[
           {title:"Warm-up",steps:[{do:"15 min easy + 3 × 1 min builds"}]},
           {title:"Main set",steps:[{do:"3 × 10 min @ race effort (5 min easy between)",note:"settle into your race/aero position; drink and fuel during the efforts"}]},
           {title:"Cool-down",steps:[{do:"10 min easy"}]}],
         cues:["Pace it like the race — you are NOT emptying the tank, you still have to run 10 km","Practice eating and drinking in aero, at effort","If the legs are good, build the final interval slightly"]};
    } else if(t.includes("3×3")||t.includes("3x3")||t.includes("opener")){
      d={label:"Bike · openers",
         focus:"Wake the legs up. Short, sharp, loads of rest — finish fresher than you started.",
         targets:"RPE 7 for a few minutes total. Prime, do not fatigue.",
         sections:[
           {title:"Warm-up",steps:[{do:"10 min easy"}]},
           {title:"Main",steps:[{do:"3 × 3 min @ race effort (3 min easy between)"}]},
           {title:"Cool-down",steps:[{do:"5 min easy"}]}],
         cues:["Stop while you still feel springy","Low volume is the point — you are tapering"]};
    } else {
      d={label:"Bike · Zone 2 aerobic",
         focus:"Build the aerobic engine without digging a hole. Smooth, fuelled, controlled.",
         targets:"HR 135–150 (zone 2) / RPE 3–4 / an 'all-day' effort. Cadence 85–95.",
         sections:[
           {title:"Warm-up",steps:[{do:"10 min easy spin",note:"lift gradually into zone 2"}]},
           {title:"Main",steps:[{do:"Steady zone 2 for the prescribed duration",note:"hold HR 135–150; if it drifts up, shift to an easier gear — this is aerobic"},{do:"4 × 20 s spin-ups",note:"high cadence 100+ in an easy gear, full recovery — neuromuscular, stays easy on HR"}]},
           {title:"Cool-down",steps:[{do:"5 min easy"}]}],
         cues:["Cap the HR — easy days are what let the hard days be hard","Round pedal stroke, no mashing; relax shoulders and hands","Drink ~1 bottle/hour and rehearse race fuelling on the longer rides"]};
    }
    d.icon="bike";
    return renderWorkout(d);
  }
  function brickDetail(s){
    const m=(s.title||"").match(/(\d+)\s*k[^0-9]*ride.*?(\d+)\s*k[^0-9]*run/i);
    const ride=m?m[1]:null, run=m?m[2]:null;
    const sim=/sim/i.test(s.title||"");
    const d={label:sim?"Brick · race simulation":"Brick · ride + run off bike",icon:"layers",
      focus:"The key weekend session: ride strong, then run on tired legs. Rehearse transitions and race fuelling.",
      targets:"Ride mostly aerobic (lift late); run at controlled effort — NOT a time trial. Eat and drink on the bike.",
      sections:[
        {title:"Ride",steps:[{do:(ride? ride+" km ride":"Ride (per today's title)"),note:"mostly zone 2; last 10–15 min build toward race effort. Fuel every 20–30 min"}]},
        {title:"Transition (T1→T2)",steps:[{do:"Practise the full transition",note:"rack the bike, helmet off, shoes/number on, out running fast — lay kit out race-style and time it"}]},
        {title:"Run off the bike",steps:[{do:(run? run+" km run off the bike":"Run off the bike (per today's title)"),note:"legs feel heavy/wobbly for ~800 m — hold form, quick cadence (90+), then settle to easy-steady"}]},
        {title:"Cool-down",steps:[{do:"5 min easy walk/jog + stretch"}]}],
      cues:["The first km off the bike is the skill — relax, shorten the stride, let the pace come to you","Fuel and take electrolytes on the bike so the run does not cramp (your known limiter)","Time your transition and trim it a little each week",sim?"Treat this like race day: same kit, same nutrition, same pacing":"Keep the run controlled — this builds durability, not a PB"]};
    return renderWorkout(d);
  }
  function sessionModal(id){
    const s=findSession(id); if(!s) return "";
    const meta=SPORT[s.kind]||{icon:"dumbbell",color:"var(--str)"};
    const isStr=["push","pull","legs"].indexOf(s.kind)>=0;
    const graded=s.comp==="hr"?"heart-rate zone":s.comp==="pace"?"pace-in-range":s.comp==="load"?"load & soreness":"completion";
    let body;
    if(isStr){ body=strengthDetail(s); }
    else if(s.detail){ body=renderWorkout(Object.assign({icon:meta.icon,label:woutLabel(s.kind)}, s.detail)); }
    else if(s.kind==="swim"){ body=swimDetail(s); }
    else if(s.kind==="bike"){ body=bikeDetail(s); }
    else if(s.kind==="brick"){ body=brickDetail(s); }
    else {
      const why={quality:"6\u00d7800 at 5:40\u20135:50 sits just under goal 10k pace — the stimulus that lifts your threshold toward sub-60. Graded on whether the reps land in the pace window.",easy:"Kept aerobic on purpose (HR 140\u2013155). Graded on time-in-zone, not pace — running these too hard is the #1 way easy days steal from your quality sessions.",long:"Aerobic base with an optional goal-pace finish. The long run is the other hard day of the week, which is why the guardrail watches what sits beside it.",bike:"Zone 2 support volume (HR 135\u2013150). Aerobic load without the impact — and the swap target if shin pain flares.",strides:"Supporting work. Light by design; the app won\'t let it drift into a hard day.",mobility:"Supporting work. Light by design.",rest:"Full recovery."}[s.kind]||"Supporting work.";
      body='<div class="coachbox"><span style="display:inline-flex;align-items:center;gap:7px;color:var(--warm);font-weight:600;font-size:12.5px">'+ic("compass",15)+' Why this session</span><p style="margin:7px 0 0;color:var(--dim);font-size:12.5px;line-height:1.5">'+why+'</p></div>';
    }
    return '<div class="modal"><div style="display:flex;justify-content:space-between;align-items:flex-start"><div><div style="display:inline-flex;align-items:center;gap:9px">'+ic(meta.icon,17)+'<h3 style="margin:0;font-size:16px;font-weight:600;color:var(--text)">'+s.title+'</h3>'+(s.keystone?'<span class="kbadge">keystone</span>':'')+'</div><div style="font-size:12px;color:var(--dim);margin-top:6px">Target \u00b7 '+s.target+' &nbsp;\u00b7&nbsp; graded on '+graded+'</div></div><button class="iconbtn" data-action="close">'+ic("x",18)+'</button></div><div style="margin-top:16px">'+body+'</div></div>';
  }

  /* ------------------------------- shell --------------------------------- */
  const NAV_PERF = [["Dashboard","layout-dashboard"],["Performance","trending-up"],["Recovery","heart-handshake"],["Disciplines","waves"],["Strength","dumbbell"],["Coaching","compass"],["Goals","flag"],["Reports","file-text"]];
  const NAV_PRENATAL = [["Dashboard","heart-handshake"],["Recovery","activity"],["Plan","calendar"]];
  const SUBTITLE = {Dashboard:"Am I improving, recovering, and on track?",Performance:"Fitness, thresholds and records over time.",Recovery:"HRV, sleep and readiness — are you absorbing the work?",Disciplines:"Swim, bike and run — where each leg stands.",Strength:"Push / Pull / Legs, captured from Garmin.",Coaching:"Today's call, the week's plan, and why.",Goals:"What you're training for.",Reports:"Automated reviews and summaries.",Plan:"Gentle movement, adjusted to how you feel."};
  const SUBTITLE_PRENATAL = {Dashboard:"Move safely — cleared, recovered, and by feel.",Recovery:"Rest, HRV and sleep — your readiness signals.",Plan:"Gentle movement, adjusted to how you feel."};
  const navItems = () => state.dashboard==="prenatal" ? NAV_PRENATAL : NAV_PERF;
  const subtitleFor = (v) => (state.dashboard==="prenatal" ? SUBTITLE_PRENATAL[v] : SUBTITLE[v]) || "";

  function viewHTML(){
    if(state.dashboard==="prenatal"){
      switch(state.view){
        case "Dashboard": return prenatalDashboard();
        case "Recovery": return prenatalRecoveryView();
        case "Plan": return prenatalPlanView();
        default: return prenatalDashboard();
      }
    }
    switch(state.view){
      case "Dashboard": return dashboardView();
      case "Performance": return performanceView();
      case "Recovery": return recoveryView();
      case "Disciplines": return disciplinesView();
      case "Strength": return strengthView();
      case "Coaching": return coachingView();
      case "Goals": return goalsView();
      case "Reports": return reportsView();
    }
    return "";
  }
  function shell(){
    const sidebar='<aside class="sidebar"><div class="sidebar-brand" style="display:flex;align-items:center;gap:10px;padding:4px 6px 22px"><div style="width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,var(--warm),var(--coral));display:grid;place-items:center;color:#0E1420">'+ic("sunrise",17)+'</div><div><div style="font-weight:700;font-size:14.5px;color:var(--text);letter-spacing:-0.2px">PerformanceOS</div><div style="font-size:10px;color:var(--muted)">'+esc(state.profileName)+' \u00b7 Garmin-first</div></div></div>'
      +'<nav class="navwrap">'+navItems().map(n=>'<button class="nav'+(state.view===n[0]?' navOn':'')+'" data-action="view" data-view="'+n[0]+'">'+ic(n[1],17)+' '+n[0]+'</button>').join("")+'</nav>'
      +'<div class="sidebar-foot" style="margin-top:auto;padding-top:16px"><div class="pcard" style="padding:12px;background:var(--panel2)"><div style="display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--dim);font-weight:600">'+ic("radio",13)+' Data source</div><div style="font-size:11px;color:var(--muted);margin:6px 0 9px;line-height:1.4">Fixtures modeled on Garmin MCP tool outputs.</div><button class="connectbtn">'+ic("zap",12)+' Connect Garmin MCP</button></div></div></aside>';
    const syncChip=state.live
      ? '<span class="chip" style="border-color:rgba(100,224,163,0.4);color:var(--good)">'+ic("radio",13)+' Live '+syncAgo(state.live.syncedAt)+'</span>'
      : '<span class="chip">'+ic("radio",13)+' Demo data</span>';
    const banner=state.live
      ? '<div class="banner" style="border-color:rgba(100,224,163,0.28);background:linear-gradient(90deg,rgba(100,224,163,0.10),rgba(100,224,163,0.02))"><span style="display:inline-flex;align-items:center;gap:8px;color:var(--good)">'+ic("check-circle-2",14)+' Live data from '+esc(state.live.source||"Garmin Connect")+' — last synced '+syncAgo(state.live.syncedAt)+'.</span></div>'
      : '<div class="banner"><span style="display:inline-flex;align-items:center;gap:8px">'+ic("shield-alert",14)+' Demo data shaped like real Garmin outputs. Add a GARMINTOKENS secret to sync live; the UI won\'t change.</span></div>';
    const main='<main class="main"><header class="topbar"><div><h1 style="margin:0;font-size:19px;font-weight:600;color:var(--text)">'+state.view+'</h1><span style="font-size:12px;color:var(--muted)">'+subtitleFor(state.view)+'</span></div>'
      +'<div style="display:flex;align-items:center;gap:10px">'+(state.dashboard==="prenatal"?'<span class="chip">'+ic("heart-handshake",13)+' By feel, not pace</span>':'<span class="chip">'+ic("calendar",13)+' '+daysToRace()+' days to '+esc(RACE.name)+'</span>')+syncChip+'</div></header>'
      +banner
      +'<div class="content fade">'+viewHTML()+'</div>'
      +(state.dashboard==="prenatal"?prenatalFooter():"")+'</main>';
    const coachFab='<button class="coachfab" data-action="coach" title="Send your coach a weekly check-in (opens Claude, pre-filled with this week\'s data)">'+ic("message-circle",18)+'<span>Weekly check-in</span></button>';
    return sidebar+main+coachFab;
  }

  function render(){
    document.getElementById("app").className="pos-root";
    document.getElementById("app").innerHTML=shell();
    renderModal();
    if(window.lucide) window.lucide.createIcons();
  }
  function renderModal(){
    const root=document.getElementById("modal-root"); const m=state.modal;
    if(!m){ root.innerHTML=""; return; }
    let inner="";
    if(m.type==="metric") inner=metricModal(m.key,m.win);
    else if(m.type==="score") inner=scoreModal(m.key);
    else if(m.type==="goal") inner=goalModal();
    else if(m.type==="session") inner=sessionModal(m.id);
    root.innerHTML='<div class="overlay" data-action="overlay">'+inner+'</div>';
    if(window.lucide) window.lucide.createIcons();
  }

  /* ------------------------------ events --------------------------------- */
  function closest(el, sel){ while(el && el!==document){ if(el.matches && el.matches(sel)) return el; el=el.parentNode; } return null; }

  document.addEventListener("click", function(e){
    const t=closest(e.target,"[data-action]"); if(!t) return;
    const a=t.getAttribute("data-action");
    if(a==="view"){ state.view=t.getAttribute("data-view"); state.modal=null; render(); }
    else if(a==="coach"){ openCoach(); }
    else if(a==="metric"){ state.modal={type:"metric",key:t.getAttribute("data-key"),win:90}; renderModal(); }
    else if(a==="score"){ state.modal={type:"score",key:t.getAttribute("data-key")}; renderModal(); }
    else if(a==="goal"){ state.modal={type:"goal"}; renderModal(); }
    else if(a==="session"){ state.modal={type:"session",id:t.getAttribute("data-id")}; renderModal(); }
    else if(a==="win"){ state.modal.win=+t.getAttribute("data-win"); renderModal(); }
    else if(a==="close"){ state.modal=null; renderModal(); }
    else if(a==="overlay"){ if(e.target===t){ state.modal=null; renderModal(); } }
    else if(a==="jump-week"){ state.week=+t.getAttribute("data-week"); render(); }
    else if(a==="week-prev"){ state.week=Math.max(1,state.week-1); render(); }
    else if(a==="week-next"){ state.week=Math.min(PHASES.length,state.week+1); render(); }
    else if(a==="save-1rm"){ saveTested(t.getAttribute("data-lift"),t); }
    else if(a==="est-1rm"){ saveEstimate(t.getAttribute("data-lift"),t); }
  });
  document.addEventListener("change", function(e){
    const t=closest(e.target,'[data-action="move"]'); if(!t) return;
    const to=t.value, from=t.getAttribute("data-day"), id=t.getAttribute("data-id");
    if(to===from) return;
    const wk=state.schedule[state.week];
    const idx=wk[from].sessions.findIndex(s=>s.id===id); if(idx<0) return;
    const s=wk[from].sessions.splice(idx,1)[0]; s.status="moved"; s.movedFrom=from; wk[to].sessions.push(s);
    render();
  });
  function rowFor(el){ return closest(el,"[data-lift]"); }
  function saveTested(lift, btn){
    const row=rowFor(btn); const val=parseFloat(row.querySelector(".rm-tested").value);
    if(val>0){ state.oneRM[lift]={v:Math.round(val),src:"manual",date:"3 Jul"}; render(); }
  }
  function saveEstimate(lift, btn){
    const row=rowFor(btn); const w=parseFloat(row.querySelector(".rm-w").value), r=parseFloat(row.querySelector(".rm-r").value);
    if(w>0&&r>0){ state.oneRM[lift]={v:epley(w,r),src:"manual",date:"3 Jul"}; render(); }
  }

  /* --------------------------- live Garmin data -------------------------- */
  function syncAgo(iso){
    const t=Date.parse(iso); if(isNaN(t)) return "recently";
    const s=Math.max(0,(Date.now()-t)/1000);
    if(s<90) return "just now";
    if(s<5400) return Math.round(s/60)+"m ago";
    if(s<172800) return Math.round(s/3600)+"h ago";
    return Math.round(s/86400)+"d ago";
  }
  // Overlay live values from data/garmin.json onto the fixtures, in place.
  function applyLive(data){
    if(!data || data.live!==true) return false;
    const m=data.metrics||{};
    Object.keys(m).forEach(k=>{ const t=byKey(k); if(t && m[k]!=null && m[k]!=="") t.value=String(m[k]); });
    const sc=data.scores||{};
    Object.keys(sc).forEach(k=>{ const t=SCORES.find(s=>s.key===k); if(t && typeof sc[k]==="number") t.value=sc[k]; });
    // Multi-sport recent sessions (swim/bike/run/brick) from fetch_garmin.py → the Disciplines log.
    if(Array.isArray(data.sessions) && data.sessions.length){
      const clean=data.sessions.filter(x=>x&&x.sport).map(x=>({
        date:String(x.date||""), sport:String(x.sport||""), type:String(x.type||""),
        detail:String(x.detail||""), metric:String(x.metric||""), hr:+x.hr||0
      }));
      if(clean.length){ SESSIONS.length=0; clean.forEach(x=>SESSIONS.push(x)); }
    }
    state.live={ syncedAt:data.syncedAt, source:data.source };
    return true;
  }
  function loadLiveData(){
    // Registry: resolve the active profile's display name (non-fatal if missing).
    fetch("data/profiles.json?t="+Date.now(),{cache:"no-store"})
      .then(r=>r.ok?r.json():null)
      .then(reg=>{
        const p=reg && reg.profiles && reg.profiles[state.profile];
        if(p && p.name){ state.profileName=p.name; render(); }
      })
      .catch(()=>{});
    // This profile's settings (dashboard type + persona state).
    fetch("data/"+state.profile+"/profile.json?t="+Date.now(),{cache:"no-store"})
      .then(r=>r.ok?r.json():null)
      .then(pr=>{
        if(!pr) return;
        if(pr.dashboard){ state.dashboard=pr.dashboard; }
        if(pr.pregnancy){ state.pregnancy=pr.pregnancy; }
        if(pr.race){ const r=pr.race; RACE={ name:r.name||RACE.name, event:r.event||RACE.event, date:r.date?new Date(r.date):RACE.date, goal:r.goal||RACE.goal, goalSec:r.goalSec||RACE.goalSec, splits:(Array.isArray(r.splits)&&r.splits.length)?r.splits:RACE.splits }; }
        // Land on a valid default view for this dashboard type.
        if(state.dashboard==="prenatal" && ["Performance","Disciplines","Strength","Goals","Reports"].indexOf(state.view)>=0){ state.view="Dashboard"; }
        render();
      })
      .catch(()=>{});
    // This profile's training plan (falls back to the built-in demo block).
    fetch("data/"+state.profile+"/plan.json?t="+Date.now(),{cache:"no-store"})
      .then(r=>r.ok?r.json():null)
      .then(p=>{ if(applyPlan(p)) render(); })
      .catch(()=>{ /* no plan file — keep demo block */ });
    // This profile's live Garmin data.
    fetch("data/"+state.profile+"/garmin.json?t="+Date.now(),{cache:"no-store"})
      .then(r=>r.ok?r.json():null)
      .then(d=>{ if(applyLive(d)) render(); })
      .catch(()=>{ /* offline or no file — keep demo fixtures */ });
  }

  /* ----------------------- weekly coach check-in ------------------------- */
  // Build a pre-filled coaching update from whatever the dashboard is showing
  // (live values after a sync, fixtures otherwise).
  function coachPrompt(){
    const mv=(k)=>{ const m=byKey(k); return m?m.value:"—"; };
    const src=state.live?("live, synced "+syncAgo(state.live.syncedAt)):"demo data";
    if(state.dashboard==="prenatal") return prenatalCoachPrompt(mv, src);
    return [
"You are my triathlon coach (Apex). Below is my weekly check-in for my goal race.",
"Review how my week went across swim, bike and run, then suggest adjustments to next week. Ask me anything you need.",
"",
"[profile: "+state.profile+"]   (any plan changes apply ONLY to this profile)",
"",
"HOW MY WEEK FELT (I will fill this in):",
"- Overall how training felt (1-10) and why:",
"- Any niggles, pain or injury concerns (especially shins):",
"- Sleep and life stress this week:",
"- Sessions I completed / missed / moved:",
"- Anything I want changed next week:",
"",
"MY CURRENT DATA (from my dashboard — "+src+"):",
"- Goal: "+RACE.name+" ("+RACE.event+"), "+daysToRace()+" days out, target "+RACE.goal,
"- Projected finish: "+hms(splitSum("projSec"))+" vs target "+hms(splitSum("targetSec")),
"- Swim CSS: "+mv("css")+"/100m | Bike FTP: "+mv("ftp")+" W | Run threshold: "+mv("threshold")+"/km | VO2 max: "+mv("vo2"),
"- HRV: "+mv("hrv")+" ms | Resting HR: "+mv("rhr")+" bpm | Sleep: "+mv("sleep")+" | Body Battery: "+mv("battery"),
"- This week is Week "+CURRENT_WEEK+" ("+((PHASES[CURRENT_WEEK-1]||{}).phase||"")+")."
    ].join("\n");
  }

  function prenatalCoachPrompt(mv, src){
    const p=state.pregnancy||{};
    const stage=p.trimester?("trimester "+p.trimester):(p.status||"stage to confirm");
    const cleared=p.clearedByProvider===true ? "yes" : "not yet";
    return [
"You are my prenatal fitness coach. This is my weekly check-in. You are NOT a medical professional and must not give medical advice — keep guidance gentle and conservative, base effort on the talk-test / how I feel (never pace or PBs), and tell me to confirm anything with my OB/GYN or midwife. If I mention any warning sign (bleeding, contractions, fluid leak, chest pain, breathlessness, dizziness, headache, calf pain/swelling, reduced fetal movement), tell me to stop and contact my provider or emergency care immediately.",
"Review my week, then suggest only gentle, stage-appropriate adjustments to next week — and do not progress load unless I confirm I'm cleared by my provider.",
"",
"[profile: "+state.profile+"]   (any plan changes apply ONLY to this profile)",
"",
"MY PREGNANCY: stage = "+stage+" | provider-cleared to exercise = "+cleared,
"",
"HOW MY WEEK FELT (I'll fill this in):",
"- Overall energy and how movement felt (1-10):",
"- Any symptoms or warning signs (bleeding, cramping, dizziness, pain, etc.):",
"- Sleep, nausea and life stress this week:",
"- Sessions I did / skipped (and why):",
"- Anything I want to change or ask:",
"",
"MY CURRENT DATA (from my dashboard — "+src+"):",
"- HRV: "+mv("hrv")+" ms | Resting HR: "+mv("rhr")+" bpm | Sleep score: "+mv("sleep")+" | Body Battery: "+mv("battery"),
"- Readiness: "+((SCORES.find(s=>s.key==="readiness")||{}).value||"—")+"/100",
"- This week is a gentle '"+((PHASES[state.week-1]||{}).phase||"base")+"' week; I move by feel."
    ].join("\n");
  }
  function openCoach(){
    const text=coachPrompt();
    // Copy to clipboard as a fallback so the full update is always pasteable,
    // regardless of any URL-length limits at the destination.
    try{ if(navigator.clipboard) navigator.clipboard.writeText(text).catch(()=>{}); }catch(e){}
    const url=COACH_BASE+"?q="+encodeURIComponent(text);
    window.open(url,"_blank","noopener");
  }

  render();
  loadLiveData();
})();
