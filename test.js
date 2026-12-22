// Testes do bloco CORE de index.html. Correr com: node test.js
"use strict";
const fs=require("fs"),path=require("path"),assert=require("assert");
const html=fs.readFileSync(path.join(__dirname,"index.html"),"utf8");
const core=html.slice(html.indexOf("//<CORE"),html.indexOf("//</CORE"));
assert(core.length>100,"bloco CORE não encontrado");
assert(!/\b(document|window|navigator|localStorage)\b/.test(core),"o CORE tem de ser puro (sem DOM)");
const C=new Function(core+`;return {PIDS,BY,COMPOSITES,CBY,SIGNALS,SIG,GROUPS,cleanLines,payloads,decodePid,decodeComposite,parseSupported,decodeDtcs,decodeVin,decodeReadiness,simRespond,simReset,describeDtc,CALC,tripNew,tripStep,accelNew,accelStep,alertLevel,LIMITS,fmtTime,recPick,recLine,recCsv};`)();

let n=0,fail=0;
function test(name,fn){n++;try{fn();}catch(e){fail++;console.log("FALHA "+name+"\n  "+e.message);}}
const near=(a,b,eps=1e-3)=>assert(a!=null&&Math.abs(a-b)<=eps,`esperado ${b}, obtido ${a}`);
const dec=(pid,hex)=>C.decodePid("41 "+pid+" "+hex,C.BY[pid]);

/* ---- PIDs simples: [pid, bytes, esperado] ---- */
const CASES=[
 ["04","80",128*100/255],["05","7B",83],["0B","96",150],["0C","1A F8",1726],["0D","64",100],["0F","46",30],
 ["10","09 C4",25],["11","FF",100],["23","0F A0",40000],["33","65",101],["42","37 14",14.1],["46","34",12],["5C","84",92],["5E","00 50",4],
 ["1F","01 2C",300],["21","01 00",256],["2C","80",128*100/255],["2D","80",0],["2D","00",-100],["2F","FF",100],
 ["30","07",7],["31","04 D2",1234],["3C","19 00",600],["49","33",20],["4A","66",40],["4D","00 3C",60],
 ["5D","69 00",0],["5D","69 80",1],["61","7D",0],["62","E1",100],["63","01 40",320],["A6","00 26 25 A0",250000],
];
CASES.forEach(([pid,hex,exp])=>test("PID "+pid+" = "+exp,()=>near(dec(pid,hex),exp)));
test("todos os PIDs simples têm um caso",()=>{const t=new Set(CASES.map(c=>c[0]));C.PIDS.forEach(d=>assert(t.has(d.pid),"sem caso para "+d.pid));});
test("resposta curta dá null",()=>assert.strictEqual(dec("A6","00 26"),null));

/* ---- NO DATA e ruído ---- */
for(const r of ["NO DATA","?","UNABLE TO CONNECT","STOPPED","CAN ERROR","BUS INIT: ...ERROR","SEARCHING...\rNO DATA",""]){
  test("sem dados: "+JSON.stringify(r),()=>{
    assert.strictEqual(C.decodePid(r,C.BY["0C"]),null);
    assert.strictEqual(C.decodeComposite(r,C.CBY["78"]),null);
    assert.deepStrictEqual(C.parseSupported(r,0),[]);
    assert.deepStrictEqual(C.decodeDtcs(r,"43"),[]);
    assert.strictEqual(C.decodeVin(r),null);
    assert.strictEqual(C.decodeReadiness(r),null);
  });
}
test("SEARCHING antes da resposta",()=>near(C.decodePid("SEARCHING...\r41 0C 1A F8",C.BY["0C"]),1726));

/* ---- Bitmaps ---- */
test("bitmap 0100",()=>{const s=C.parseSupported("41 00 BE 3F A8 13",0);assert(s.includes(1)&&s.includes(0x0C)&&s.includes(0x20));assert(!s.includes(2));});
test("bitmap 01A0 com A6",()=>assert(C.parseSupported("41 A0 04 00 00 00",0xA0).includes(0xA6)));
test("bitmap com duas centralinas junta os dois",()=>{const s=C.parseSupported("41 00 80 00 00 00\r41 00 00 10 00 00",0);assert(s.includes(1)&&s.includes(12));});

/* ---- Multi-linha ---- */
test("VIN multi-linha",()=>assert.strictEqual(C.decodeVin("014\r0: 49 02 01 57 41 55\r1: 5A 5A 5A 38 4B 58 58\r2: 41 30 30 30 30 30 31"),"WAUZZZ8KXXA000001"));
test("DTC multi-linha CAN",()=>assert.deepStrictEqual(C.decodeDtcs("00A\r0: 43 04 01 01 02 99\r1: 20 02 04 01 00 00 00","43"),["P0101","P0299","P2002","P0401"]));
test("PID de 9 bytes multi-linha (78)",()=>{
  const r=C.decodeComposite("00B\r0: 41 78 07 19 00 0F\r1: 3C 0D AC 00 00 AA AA",C.CBY["78"]);
  near(r.values["78.s1"],600);near(r.values["78.s2"],350);near(r.values["78.s3"],310);
  assert(!("78.s4" in r.values),"o sensor 4 não está declarado");
});
test("multi-linha sem espaços (ATS0)",()=>near(C.decodeComposite("00B\r0:417807190 00F\r1:3C0DAC0000",C.CBY["78"]).values["78.s1"],600));

/* ---- Compostos ---- */
const comp=(pid,hex)=>C.decodeComposite("41 "+pid+" "+hex,C.CBY[pid]);
const check=(pid,hex,exp)=>test("PID "+pid+" composto "+hex,()=>{
  const v=comp(pid,hex).values;
  assert.deepStrictEqual(Object.keys(v).sort(),Object.keys(exp).sort());
  for(const k in exp){if(exp[k]===null)assert.strictEqual(v[k],null);else near(v[k],exp[k]);}
});
check("69","07 33 30 80 FF FF FF",{"69.acmd":20,"69.aact":48*100/255,"69.aerr":0});
check("69","38 FF FF FF FF 00 00",{"69.bcmd":100,"69.bact":0,"69.berr":-100});
check("73","03 27 74 00 01",{"73.b1":101,"73.b2":0.01});
check("74","01 13 88 FF FF",{"74.a":50000});
check("75","0F 3C 8C 11 30 0F 3C",{"75.cin":20,"75.cout":100,"75.tin":400,"75.tout":350});
check("77","03 50 4B 00 00",{"77.s1":40,"77.s2":35});
check("7A","07 FF 9C 27 74 00 02",{"7A.dp":-1,"7A.in":101,"7A.out":0.02});
check("7B","01 01 F4 FF FF FF FF",{"7B.dp":5});
check("7C","03 0F 3C 0E D8 FF FF FF FF",{"7C.in1":350,"7C.out1":340});
check("8B","73 03 80 01 2C 01 F4",{"8B.state":1,"8B.type":1,"8B.trig":128*100/255,"8B.time":300,"8B.dist":500});
check("7A","07 01 F4",{"7A.dp":5,"7A.in":null,"7A.out":null});
test("composto sem sensores declarados devolve hex em bruto",()=>{const r=comp("7A","00 01 02 03 04 05 06");assert.deepStrictEqual(r.values,{});assert.strictEqual(r.hex,"00010203040506");});

/* ---- Tabelas coerentes ---- */
test("cada sinal tem grupo válido",()=>C.SIGNALS.forEach(s=>assert(C.GROUPS.includes(s.group),s.id+" "+s.group)));
test("ids de sinal únicos",()=>assert.strictEqual(new Set(C.SIGNALS.map(s=>s.id)).size,C.SIGNALS.length));

/* ---- Simulador ---- */
test("simulador declara todos os PIDs",()=>{
  const sup=[];for(const b of [0,32,64,96,128,160,192])sup.push(...C.parseSupported(C.simRespond("01"+b.toString(16).padStart(2,"0"),0),b));
  [...C.PIDS,...C.COMPOSITES].forEach(d=>assert(sup.includes(parseInt(d.pid,16)),"falta "+d.pid));
});
test("simulador responde e é descodificado em todos os PIDs",()=>{
  for(let t=0;t<130;t+=3.7){
    C.PIDS.forEach(d=>{const v=C.decodePid(C.simRespond("01"+d.pid,t),d);assert(Number.isFinite(v),d.pid+" t="+t);});
    C.COMPOSITES.forEach(d=>{const r=C.decodeComposite(C.simRespond("01"+d.pid,t),d);assert(r&&Object.keys(r.values).length,d.pid);
      for(const k in r.values)assert(Number.isFinite(r.values[k]),k+" t="+t);});
  }
});
test("simulador para, arranca e passa os 100 km/h",()=>{
  const v=[];for(let t=0;t<120;t+=0.5)v.push(C.decodePid(C.simRespond("010D",t),C.BY["0D"]));
  assert(v.includes(0)&&v.some(x=>x>=100));
});
test("apagar no simulador",()=>{
  C.simReset();assert.strictEqual(C.decodeDtcs(C.simRespond("03",0),"43").length,2);
  C.simRespond("04",0);assert.strictEqual(C.decodeDtcs(C.simRespond("03",0),"43").length,0);
  assert.strictEqual(C.simRespond("020200",0),"NO DATA");C.simReset();
});

/* ---- Calculados ---- */
const calc=(id,v)=>C.CALC.find(c=>c.id===id).fn(v);
test("turbo relativo com barométrica",()=>near(calc("boost",{"0B":201,"33":101}),1));
test("turbo relativo sem barométrica usa 101,3",()=>near(calc("boost",{"0B":201.3}),1));
test("binário = PID62 x PID63 / 100",()=>near(calc("torque",{"62":50,"63":320}),160));
test("potência em cv = binário x rpm / 7023",()=>near(calc("power",{"62":100,"63":320,"0C":4000}),320*4000/7023));
test("consumo L/100 só acima de 5 km/h",()=>{near(calc("cons",{"5E":6,"0D":100}),6);assert.strictEqual(calc("cons",{"5E":1,"0D":5}),null);});
test("sem leituras não há calculados",()=>C.CALC.forEach(c=>assert.strictEqual(c.fn({}),null,c.id)));

/* ---- Viagem ---- */
test("distância, duração, média e máximo",()=>{
  const t=C.tripNew();for(let i=0;i<=3600;i+=2)C.tripStep(t,i*1000,i===10?130:90);
  near(t.time,3600);near(t.dist,90,0.2);near(t.dist/(t.time/3600),90,0.2);assert.strictEqual(t.vmax,130);
});
test("pausas maiores que 5 s não contam",()=>{const t=C.tripNew();C.tripStep(t,0,100);C.tripStep(t,1000,100);C.tripStep(t,60000,100);near(t.time,1);});

/* ---- 0 a 100 ---- */
const run=samples=>{const a=C.accelNew();samples.forEach(([t,v])=>C.accelStep(a,t,v));return a;};
test("0-100 interpola a chegada",()=>{const a=run([[0,0],[1000,0],[1500,10],[2500,30],[4500,45],[6500,65],[8500,80],[9500,90],[10500,110]]);assert.strictEqual(a.state,"done");near(a.result,9);});
test("0-100 só começa depois de parado",()=>assert.strictEqual(run([[0,50],[1000,110]]).state,"idle"));
test("0-100 aborta se voltar a parar",()=>assert.strictEqual(run([[0,0],[500,20],[1000,0]]).state,"ready"));
test("0-100 aborta com falha de leitura longa",()=>assert.strictEqual(run([[0,0],[500,20],[6000,120]]).state,"idle"));
test("0-100 guarda o último resultado",()=>{const a=run([[0,0],[1000,50],[2000,100],[3000,0]]);assert.strictEqual(a.state,"ready");assert(a.result>0);});

/* ---- Alertas ---- */
const al=(id,v,rpm)=>C.alertLevel(id,v,rpm,C.LIMITS);
test("líquido",()=>{assert.strictEqual(al("05",105),"");assert.strictEqual(al("05",106),"bad");});
test("óleo",()=>{assert.strictEqual(al("5C",130),"");assert.strictEqual(al("5C",131),"bad");});
test("bateria parado e a trabalhar",()=>{
  assert.strictEqual(al("batt",12.1,0),"");assert.strictEqual(al("batt",11.9,0),"warn");
  assert.strictEqual(al("42",13.0,800),"warn");assert.strictEqual(al("42",13.3,800),"");
  assert.strictEqual(al("42",12.5,null),"");
});
test("sem valor não há alerta",()=>assert.strictEqual(al("05",null),""));
test("tempo formatado",()=>{assert.strictEqual(C.fmtTime(65),"1:05");assert.strictEqual(C.fmtTime(3725),"1:02:05");});

/* ---- Gravação de viagem ---- */
test("pede sempre os principais e roda um dos outros",()=>{
  assert.deepStrictEqual(C.recPick(["0C","0D"],["05","5C"],0),["0C","0D","05"]);
  assert.deepStrictEqual(C.recPick(["0C","0D"],["05","5C"],3),["0C","0D","5C"]);
  assert.deepStrictEqual(C.recPick(["0C"],[],7),["0C"]);
});
const COLS=[{id:"0C",name:"Rotações",unit:"rpm",dp:0},{id:"boost",name:"Turbo",unit:"bar",dp:2},{id:"05",name:"Líquido",unit:"°C",dp:0},{id:"hex7A",name:"PID 7A (bruto)",unit:"",dp:0}];
test("linha só com o que foi lido, vírgula decimal",()=>assert.strictEqual(C.recLine(12.34,0,COLS,{"0C":1726.25,"boost":0.5,"hex7A":"0700AA"}),"12,3;;1726;0,50;;0700AA"));
test("linha com marca e zero não fica vazio",()=>assert.strictEqual(C.recLine(1,2,COLS,{"0C":0}),"1,0;2;0;;;"));
test("CSV com cabeçalho de contexto",()=>{
  const l=C.recCsv(["Carro: A4","Avarias: P0299"],COLS,["1,0;;800;;;"]).split("\n");
  assert.deepStrictEqual(l,["# Carro: A4","# Avarias: P0299","tempo_s;marca;Rotações (rpm);Turbo (bar);Líquido (°C);PID 7A (bruto)","1,0;;800;;;"]);
});

console.log((n-fail)+"/"+n+" testes passaram");
process.exit(fail?1:0);
