import { useState, useEffect, useMemo, useCallback, useRef, memo } from "react";
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, onAuthStateChanged } from "firebase/auth";
import { getFirestore, doc, setDoc, writeBatch, onSnapshot, enableIndexedDbPersistence } from "firebase/firestore";
import Archivo from "./Archivo.jsx";

// ── Firebase ──────────────────────────────────────────────────────────────────
const firebaseConfig = {
  apiKey: "AIzaSyAoe1TpiHG2nQhfTAXn5HrlUP_na-QmKWw",
  authDomain: "edutrack-559a7.firebaseapp.com",
  projectId: "edutrack-559a7",
  storageBucket: "edutrack-559a7.firebasestorage.app",
  messagingSenderId: "1067611331264",
  appId: "1:1067611331264:web:03574d376f1c08aca16b25",
};
const fbApp     = initializeApp(firebaseConfig);
const auth      = getAuth(fbApp);
const db        = getFirestore(fbApp);
const gProvider = new GoogleAuthProvider();

// Persistencia offline — guarda copia local para usar sin internet
let persistenciaCaida = false;
enableIndexedDbPersistence(db).catch(err => {
  if (err.code === "failed-precondition") {
    persistenciaCaida = true;
    console.log("Offline: múltiples pestañas abiertas");
  } else if (err.code === "unimplemented") {
    console.log("Offline: navegador no soportado");
  }
});

// ── Helpers ───────────────────────────────────────────────────────────────────
const uid     = () => Math.random().toString(36).slice(2, 9);
const today   = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const manana  = () => {
  const d = new Date();
  d.setDate(d.getDate()+1);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const fmtFull = (d) => new Date(d + "T00:00").toLocaleDateString("es-AR", { weekday: "short", day: "2-digit", month: "short" });
const esc = (s) => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
// ── Markdown renderer mínimo ─────────────────────────────────────────────────
const inlineFormat = (text, key="") => {
  const parts = [];
  const re = /(\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`)/g;
  let last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[2]) parts.push(<strong key={key+m.index}>{m[2]}</strong>);
    else if (m[3]) parts.push(<em key={key+m.index}>{m[3]}</em>);
    else if (m[4]) parts.push(<code key={key+m.index} style={{background:"rgba(0,0,0,.07)",borderRadius:3,padding:"0 4px",fontFamily:"'DM Mono',monospace",fontSize:"0.9em"}}>{m[4]}</code>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length ? parts : [text];
};
const renderMd = (text) => {
  if (!text) return null;
  const lines = text.split("\n");
  const els = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^[-*] /.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*] /.test(lines[i])) { items.push(lines[i].replace(/^[-*] /,"")); i++; }
      els.push(<ul key={els.length} style={{paddingLeft:16,margin:"4px 0"}}>{items.map((it,j)=><li key={j} style={{marginBottom:2}}>{inlineFormat(it,j+"")}</li>)}</ul>);
      continue;
    }
    if (/^\d+\. /.test(line)) {
      const items = [];
      while (i < lines.length && /^\d+\. /.test(lines[i])) { items.push(lines[i].replace(/^\d+\. /,"")); i++; }
      els.push(<ol key={els.length} style={{paddingLeft:16,margin:"4px 0"}}>{items.map((it,j)=><li key={j} style={{marginBottom:2}}>{inlineFormat(it,j+"")}</li>)}</ol>);
      continue;
    }
    if (line.trim()==="") { els.push(<div key={els.length} style={{height:6}}/>); i++; continue; }
    els.push(<div key={els.length} style={{marginBottom:2}}>{inlineFormat(line, els.length+"")}</div>);
    i++;
  }
  return els;
};



// Aviso flotante para validaciones (sin estado, funciona desde cualquier formulario)
const avisar = (msg, ok) => {
  try {
    document.getElementById("et-toast")?.remove();
    const el = document.createElement("div");
    el.id = "et-toast"; el.setAttribute("role","alert"); el.textContent = msg;
    el.style.cssText = `position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 14px);transform:translateX(-50%);z-index:99999;width:max-content;background:${ok?'#047857':'#B91C1C'};color:#fff;padding:11px 18px;border-radius:12px;font:600 13.5px/1.35 'DM Sans',system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.28);max-width:calc(100vw - 32px);text-align:center;`;
    document.body.appendChild(el);
    setTimeout(()=>el.remove(), Math.max(3500, String(msg).length*70));
  } catch(e) {}
};
const fmtP = (v) => v==null ? "—" : (Number.isInteger(v*2) ? v.toFixed(1) : v.toFixed(2));
const faltaMsg = (lista) => lista.length ? `Falta completar: ${lista.join(", ")}` : null;

// FIX: día de semana correcto para Argentina (lunes=0)
const diaSemana = (fecha) => {
  const d = new Date(fecha + "T00:00");
  const dia = d.getDay(); // 0=dom,1=lun,...,6=sab
  return dia === 0 ? 6 : dia - 1; // lun=0 ... dom=6
};

const COLORES    = ["#3B82F6","#10B981","#F59E0B","#EF4444","#8B5CF6","#EC4899","#06B6D4","#84CC16","#F97316","#6366F1","#14B8A6","#E879F9","#FBBF24","#34D399","#60A5FA"];
const MOTIVATIONS= ["El esfuerzo de hoy es el éxito de mañana.","Cada página que estudiás te acerca a tu meta.","La constancia vence al talento cuando el talento no es constante.","No se trata de ser el mejor, sino de ser mejor que ayer.","Estudiar es invertir en la única cosa que nadie puede quitarte."];
const DIAS       = ["Lunes","Martes","Miércoles","Jueves","Viernes"];
const HORAS      = ["7:15","8:00","8:45","9:30","10:15","11:00","11:30","12:15","13:00","13:45","14:30","15:15","16:00","16:45","17:30"];
// Cuánto vale una falta: usa "valor" (1, 0,5, 0,25…) y, en registros viejos, "media"; la tardanza no cuenta
const valorFalta = (a) => a.tipo==="tardanza" ? 0
  : (a.valor!==undefined && a.valor!=="" && !isNaN(Number(a.valor))) ? Number(a.valor) : (a.media ? 0.5 : 1);
const TIPOS_EVAL = ["Escrita","Oral","Práctica","Conceptual","Desempeño Global","TP"];
const TRI_LBL    = ["1° Trimestre","2° Trimestre","3° Trimestre"];

const INIT = {
  materias:[
    {id:"m1",nombre:"Matemática",color:COLORES[0]},{id:"m2",nombre:"Lengua",color:COLORES[1]},
    {id:"m3",nombre:"Historia",color:COLORES[2]},{id:"m4",nombre:"Biología",color:COLORES[3]},
    {id:"m5",nombre:"Inglés",color:COLORES[4]},{id:"m6",nombre:"Física",color:COLORES[5]},
    {id:"m7",nombre:"Química",color:COLORES[6]},{id:"m8",nombre:"Ed. Física",color:COLORES[7]},
  ],
  calificaciones:[],agenda:[],asistencia:[],asistenciaMateria:[],profesores:[],horario:[],
  trimestres:[
    {inicio:"",fin:"",cerrado:false,promedios:{}},
    {inicio:"",fin:"",cerrado:false,promedios:{}},
    {inicio:"",fin:"",cerrado:false,promedios:{}},
  ],
  diasEspeciales:[],
  objetivos:{},
  recuperatorios:[],
  enlaces:[],
  config:{nombre:"Mi Escuela",alumno:"Estudiante",anio:"2026",motivacion:true,darkMode:false},
};

// ── Ciclos lectivos ───────────────────────────────────────────────────────────
// Cada ciclo (2026, 2027…) vive en su propio documento: usuarios/{uid}/ciclos/{año}
// Lo global (config, enlaces, bultos del archivo, lista de ciclos y ciclo activo) vive en usuarios/{uid}
const CICLO_KEYS  = ["materias","calificaciones","agenda","asistencia","asistenciaMateria","profesores","horario","trimestres","diasEspeciales","objetivos","recuperatorios"];
const GLOBAL_KEYS = ["config","enlaces","bultos"];
const clone       = (x) => JSON.parse(JSON.stringify(x));
const pickCiclo   = (d) => Object.fromEntries(CICLO_KEYS.map(k => [k, clone(d?.[k] ?? INIT[k])]));
const CICLO_VACIO = pickCiclo({});
const anioActual  = () => String(new Date().getFullYear());
const esAnio      = (s) => /^\d{4}$/.test(String(s));

// Crea la estructura de ciclos la primera vez (usuario nuevo) o migra los datos
// del formato anterior. Se hace en un solo batch (atómico).
// Los campos viejos del documento raíz NO se borran: quedan como respaldo.
async function prepararEstructura(user, d) {
  const rootRef = doc(db, "usuarios", user.uid);
  const batch   = writeBatch(db);
  if (d) {
    const anio = esAnio(d.config?.anio) ? String(d.config.anio) : anioActual();
    batch.set(doc(db, "usuarios", user.uid, "ciclos", anio), pickCiclo(d));
    batch.set(rootRef, { ciclos: [anio], cicloActivo: anio }, { merge: true });
  } else {
    const anio = anioActual();
    batch.set(doc(db, "usuarios", user.uid, "ciclos", anio), pickCiclo({}));
    batch.set(rootRef, {
      ciclos: [anio], cicloActivo: anio,
      config: { ...INIT.config, alumno: user.displayName || "Estudiante" },
      enlaces: [],
    }, { merge: true });
  }
  await batch.commit();
}

// ── Tema claro/oscuro ─────────────────────────────────────────────────────────
const LIGHT = {
  bg:"#F5F6FA", card:"#FFFFFF", sidebar:"#FFFFFF", topbar:"rgba(255,255,255,.86)",
  border:"#EAECF3", border2:"#DDE1EC",
  text:"#111827", text2:"#374151", text3:"#6B7280", text4:"#9CA3AF",
  inp:"#F9FAFC", inpBorder:"#DDE1EC", inpText:"#111827",
  hover:"#F1F3F9", activeNav:"#EEF2FF", activeNavText:"#4338CA",
  rowHover:"#F8F9FC", tableHead:"#F8F9FC",
  btnGhostBg:"transparent", btnGhostText:"#4B5563", btnGhostBorder:"#DDE1EC",
  shadow:"0 1px 2px rgba(16,24,40,.04), 0 4px 20px rgba(16,24,40,.05)",
};
const DARK = {
  bg:"#0B0F1A", card:"#121827", sidebar:"#0F1422", topbar:"rgba(15,20,34,.86)",
  border:"#1F283C", border2:"#2A3550",
  text:"#E8ECF4", text2:"#C5CDDC", text3:"#8E9AB1", text4:"#66728B",
  inp:"#0B0F1A", inpBorder:"#2A3550", inpText:"#E8ECF4",
  hover:"#1A2236", activeNav:"rgba(99,102,241,.18)", activeNavText:"#A5B4FC",
  rowHover:"#161E31", tableHead:"#0F1524",
  btnGhostBg:"transparent", btnGhostText:"#A3AEC4", btnGhostBorder:"#2A3550",
  shadow:"0 1px 2px rgba(0,0,0,.4), 0 6px 24px rgba(0,0,0,.28)",
};

// Colores semánticos (ok / aviso / error / info / violeta) y acento.
// Se usan en el código como var(--ok-bg), var(--danger-fg), etc. y cambian solos en modo oscuro.
const SEM_LIGHT = `
  --accent:#4F46E5;--accent-hover:#4338CA;--accent-soft:#EEF2FF;--accent-ring:rgba(79,70,229,.22);
  --ok-bg:#ECFDF5;--ok-bd:#A7F3D0;--ok-fg:#047857;
  --warn-bg:#FFFBEB;--warn-bd:#FDE68A;--warn-fg:#B45309;
  --danger-bg:#FEF2F2;--danger-bd:#FECACA;--danger-fg:#B91C1C;
  --info-bg:#EFF6FF;--info-bd:#BFDBFE;--info-fg:#1D4ED8;
  --violet-bg:#F5F3FF;--violet-bd:#DDD6FE;--violet-fg:#6D28D9;`;
const SEM_DARK = `
  --accent:#6366F1;--accent-hover:#7478F7;--accent-soft:rgba(99,102,241,.16);--accent-ring:rgba(129,140,248,.32);
  --ok-bg:rgba(16,185,129,.14);--ok-bd:rgba(16,185,129,.38);--ok-fg:#6EE7B7;
  --warn-bg:rgba(245,158,11,.14);--warn-bd:rgba(245,158,11,.38);--warn-fg:#FCD34D;
  --danger-bg:rgba(239,68,68,.14);--danger-bd:rgba(239,68,68,.4);--danger-fg:#FCA5A5;
  --info-bg:rgba(59,130,246,.15);--info-bd:rgba(59,130,246,.4);--info-fg:#93C5FD;
  --violet-bg:rgba(139,92,246,.17);--violet-bd:rgba(139,92,246,.42);--violet-fg:#C4B5FD;`;

// ── Íconos (SVG de línea, sin dependencias) ───────────────────────────────────
const ICONS = {
  home:      '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  chevL:     '<path d="M15 18l-6-6 6-6"/>',
  chevR:     '<path d="M9 18l6-6-6-6"/>',
  plus:      '<path d="M12 5v14"/><path d="M5 12h14"/>',
  check:     '<path d="M20 6 9 17l-5-5"/>',
  x:         '<path d="M18 6 6 18"/><path d="M6 6l12 12"/>',
  link:      '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  edit:      '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash:     '<path d="M3 6h18"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  message:   '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  info:      '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  dashboard: '<rect width="7" height="9" x="3" y="3" rx="1.5"/><rect width="7" height="5" x="14" y="3" rx="1.5"/><rect width="7" height="9" x="14" y="12" rx="1.5"/><rect width="7" height="5" x="3" y="16" rx="1.5"/>',
  book:      '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  chart:     '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  calendar:  '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/><path d="m9 16 2 2 4-4"/>',
  userCheck: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/>',
  users:     '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  clock:     '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  trending:  '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  file:      '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  sliders:   '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
  moon:      '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  sun:       '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  logout:    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
  menu:      '<line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/>',
  cap:       '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
  folder:    '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  award:     '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
  list:      '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  sparkles:  '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
  cloud:     '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  alert:     '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
};
function Icon({ name, size = 18, stroke = 1.9, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      style={{ flexShrink: 0, ...style }} dangerouslySetInnerHTML={{ __html: ICONS[name] || "" }}/>
  );
}

function Avatar({ user, size = 28, onClick }) {
  const inicial = (user?.displayName || user?.email || "?").trim().charAt(0).toUpperCase();
  const base = { width: size, height: size, borderRadius: "50%", flexShrink: 0, cursor: onClick ? "pointer" : "default" };
  return user?.photoURL
    ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer" onClick={onClick} style={{ ...base, objectFit: "cover" }}/>
    : <div onClick={onClick} style={{ ...base, display: "grid", placeItems: "center", background: "var(--accent)", color: "#fff", fontSize: size * 0.42, fontWeight: 700 }}>{inicial}</div>;
}

// ── Global CSS ────────────────────────────────────────────────────────────────
const makeCSS = (t, dark = false) => `
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300..800;1,9..40,300..700&family=DM+Mono:wght@400;500&display=swap');
:root{
  ${dark ? SEM_DARK : SEM_LIGHT}
  --bg:${t.bg};--card:${t.card};--hover:${t.hover};--border:${t.border};--border2:${t.border2};
  --text:${t.text};--text2:${t.text2};--text3:${t.text3};--text4:${t.text4};
  color-scheme:${dark ? "dark" : "light"};
}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent;}
html,body,#root{min-height:100%;background:${t.bg};}
body{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:optimizeLegibility;}
::-webkit-scrollbar{width:9px;height:9px;}
::-webkit-scrollbar-track{background:transparent;}
::-webkit-scrollbar-thumb{background:${t.border2};border-radius:99px;border:2px solid transparent;background-clip:content-box;}
::-webkit-scrollbar-thumb:hover{background:${t.text4};background-clip:content-box;}
input,select,textarea,button{font-family:inherit;color:${t.inpText};}
button{cursor:pointer;}
input[type=checkbox]{accent-color:var(--accent);}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px;}

/* Tarjetas, badges y botones */
.card{background:${t.card};border:1px solid ${t.border};border-radius:18px;box-shadow:${t.shadow};padding:20px;}
.badge{display:inline-block;padding:3px 10px;border-radius:99px;font-size:11px;font-weight:700;letter-spacing:.01em;}
.chip{display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:99px;font-size:11px;font-weight:600;}
.btn{padding:9px 16px;border-radius:11px;border:1px solid transparent;font-size:13px;font-weight:600;line-height:1.25;transition:background .15s,border-color .15s,transform .1s,box-shadow .15s,color .15s;white-space:nowrap;}
.btn:active{transform:scale(.97);}
.btn:disabled{opacity:.5;cursor:not-allowed;}
.btn-primary{background:var(--accent);color:#fff;box-shadow:0 1px 2px rgba(79,70,229,.35),inset 0 1px 0 rgba(255,255,255,.14);}
.btn-primary:hover{background:var(--accent-hover);}
.btn-ghost{background:${t.btnGhostBg};color:${t.btnGhostText};border-color:${t.btnGhostBorder};}
.btn-ghost:hover{background:${t.hover};border-color:${t.text4};color:${t.text};}
.btn-danger{background:var(--danger-bg);color:var(--danger-fg);}
.btn-danger:hover{border-color:var(--danger-bd);}
.icon-btn{width:34px;height:34px;border-radius:10px;border:1px solid transparent;background:none;color:${t.text3};display:inline-grid;place-items:center;transition:background .15s,color .15s;flex-shrink:0;}
.icon-btn:hover{background:${t.hover};color:${t.text};}

/* Formularios */
.inp{width:100%;padding:10px 12px;border-radius:11px;border:1px solid ${t.inpBorder};font-size:13px;outline:none;transition:border-color .15s,box-shadow .15s;background-color:${t.inp};color:${t.inpText};}
.inp:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-ring);background-color:${t.card};}
.inp::placeholder{color:${t.text4};}
.inp option{background:${t.card};color:${t.inpText};}
select.inp{appearance:none;-webkit-appearance:none;padding-right:30px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%239CA3AF' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 10px center;}
.lbl{font-size:11px;font-weight:700;color:${t.text3};text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px;}
.rw{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;}
.info-box{background:var(--info-bg);border:1px solid var(--info-bd);border-radius:12px;padding:10px 14px;font-size:12px;color:var(--info-fg);line-height:1.5;}

/* Títulos */
.sec-title{display:flex;align-items:center;gap:12px;font-size:24px;font-weight:800;letter-spacing:-.03em;color:${t.text};margin-bottom:6px;}
.sec-ic{width:36px;height:36px;border-radius:12px;background:var(--accent-soft);color:var(--accent);display:grid;place-items:center;flex-shrink:0;}
.sec-sub{font-size:13.5px;color:${t.text3};margin-bottom:22px;line-height:1.5;}

/* Tablas */
table{width:100%;border-collapse:separate;border-spacing:0;}
th{text-align:left;font-size:11px;font-weight:700;color:${t.text4};text-transform:uppercase;letter-spacing:.06em;padding:10px 12px;border-bottom:1px solid ${t.border};background:${t.tableHead};}
th:first-child{border-top-left-radius:10px;} th:last-child{border-top-right-radius:10px;}
td{padding:12px;font-size:13px;color:${t.text2};border-bottom:1px solid ${t.border};}
tr:last-child td{border-bottom:none;}
tr:hover td{background:${t.rowHover};}

/* Navegación */
.sidebar{width:248px;background:${t.sidebar};display:flex;flex-direction:column;border-right:1px solid ${t.border};padding:18px 14px;gap:2px;position:fixed;top:0;left:0;height:100vh;height:100dvh;z-index:200;overflow-y:auto;transition:transform .25s ease;}
.main-wrap{margin-left:248px;min-height:100vh;background:${t.bg};}
.brand{display:flex;align-items:center;gap:11px;padding:2px 6px 16px;}
.brand-logo{width:38px;height:38px;border-radius:12px;background:linear-gradient(135deg,#4F46E5,#8B5CF6);display:grid;place-items:center;color:#fff;box-shadow:0 6px 16px rgba(79,70,229,.32);flex-shrink:0;}
.brand-name{font-size:17px;font-weight:800;letter-spacing:-.02em;color:${t.text};line-height:1.15;}
.brand-sub{font-size:11.5px;color:${t.text4};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.ciclo-box{margin:2px 0 12px;padding:10px 10px 12px;border-radius:14px;background:${t.hover};border:1px solid ${t.border};}
.nav-item{display:flex;align-items:center;gap:11px;padding:10px 12px;border-radius:12px;font-size:13.5px;font-weight:500;color:${t.text3};border:none;background:none;width:100%;text-align:left;transition:background .15s,color .15s;position:relative;}
.nav-item:hover{background:${t.hover};color:${t.text};}
.nav-item.active{background:${t.activeNav};color:${t.activeNavText};font-weight:700;}
.nav-item.active::before{content:"";position:absolute;left:-14px;top:9px;bottom:9px;width:3px;border-radius:0 3px 3px 0;background:var(--accent);}
.side-foot{margin-top:auto;padding-top:14px;display:flex;flex-direction:column;gap:10px;}
.saving-row{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--ok-fg);padding:0 6px;}
.user-card{display:flex;align-items:center;gap:8px;padding:8px;border-radius:14px;background:${t.hover};border:1px solid ${t.border};}
.user-name{font-size:12.5px;font-weight:700;color:${t.text};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.user-sub{font-size:10.5px;color:${t.text4};display:flex;align-items:center;gap:4px;}
.topbar{display:none;position:fixed;top:0;left:0;right:0;height:calc(56px + env(safe-area-inset-top,0px));padding:env(safe-area-inset-top,0px) 12px 0;background:${t.topbar};-webkit-backdrop-filter:saturate(180%) blur(14px);backdrop-filter:saturate(180%) blur(14px);border-bottom:1px solid ${t.border};z-index:199;align-items:center;gap:8px;}
.topbar-title{flex:1;display:flex;align-items:center;gap:8px;font-weight:700;font-size:15px;color:${t.text};min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
.topbar-ciclo{font-size:11px;font-weight:700;padding:3px 9px;border-radius:99px;background:var(--accent-soft);color:${t.activeNavText};font-family:'DM Mono',monospace;}
.page-body{padding:32px 36px 64px;max-width:1280px;margin:0 auto;}
.overlay{display:none;position:fixed;inset:0;background:rgba(8,12,24,.5);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);z-index:198;}
.bottom-nav{display:none;position:fixed;bottom:0;left:0;right:0;background:${t.topbar};-webkit-backdrop-filter:saturate(180%) blur(14px);backdrop-filter:saturate(180%) blur(14px);border-top:1px solid ${t.border};z-index:200;padding:6px 6px calc(6px + env(safe-area-inset-bottom,0px));}
.bn-inner{display:flex;justify-content:space-around;gap:2px;}
.bn-item{display:flex;flex-direction:column;align-items:center;gap:3px;padding:4px 2px;border:none;background:none;flex:1;font-size:10px;font-weight:600;color:${t.text4};transition:color .15s;}
.bn-ic{width:46px;height:28px;display:grid;place-items:center;border-radius:99px;transition:background .2s;}
.bn-item.active{color:${t.activeNavText};}
.bn-item.active .bn-ic{background:var(--accent-soft);}

/* Ciclos lectivos */
.banner-ciclo{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:var(--warn-bg);border:1px solid var(--warn-bd);color:var(--warn-fg);border-radius:14px;padding:10px 14px;margin-bottom:16px;font-size:13px;font-weight:600;}
.banner-ciclo .btn{margin-left:auto;}
.ciclo-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;border:1px solid ${t.border};background:${t.hover};}
.ciclo-row.active{border-color:var(--accent);background:var(--accent-soft);}
.ciclo-year{font-family:'DM Mono',monospace;font-weight:700;font-size:18px;color:${t.text};letter-spacing:-.02em;}

/* Dashboard */
.hero{position:relative;overflow:hidden;border-radius:22px;padding:24px 26px;margin-bottom:16px;color:#fff;background:linear-gradient(120deg,#4338CA 0%,#6D28D9 55%,#9333EA 100%);box-shadow:0 14px 34px rgba(79,70,229,.26);}
.hero::before,.hero::after{content:"";position:absolute;border-radius:50%;background:rgba(255,255,255,.09);pointer-events:none;}
.hero::before{width:230px;height:230px;right:-60px;top:-100px;}
.hero::after{width:150px;height:150px;right:110px;bottom:-90px;}
.hero-hello{font-size:26px;font-weight:800;letter-spacing:-.03em;line-height:1.2;}
.hero-date{font-size:13px;opacity:.82;margin-top:5px;}
.hero-date::first-letter{text-transform:uppercase;}
.hero-quote{margin-top:16px;font-size:13px;opacity:.95;font-style:italic;display:flex;gap:8px;align-items:center;max-width:620px;line-height:1.45;}
.kpi{padding:15px 16px;display:flex;flex-direction:column;gap:8px;}
.kpi-top{display:flex;justify-content:space-between;align-items:center;gap:6px;}
.kpi-label{line-height:1.25;font-size:10.5px;font-weight:700;color:${t.text4};text-transform:uppercase;letter-spacing:.06em;}
.kpi-ic{width:28px;height:28px;border-radius:9px;display:grid;place-items:center;flex-shrink:0;}
.kpi-val{font-family:'DM Mono',monospace;font-weight:700;line-height:1;letter-spacing:-.03em;}
.kpi-sub{font-size:11px;color:${t.text4};min-height:14px;}

/* Grillas */
.g2{display:grid;grid-template-columns:1fr 1fr;gap:16px;}
.gkpi{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;}
.gst{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;}
@media (max-width:760px){.gst{grid-template-columns:repeat(2,1fr);}}
.gcals{display:grid;grid-template-columns:1fr 260px;gap:16px;}
.gasist{display:grid;grid-template-columns:260px 1fr;gap:16px;}
.tscroll{overflow-x:auto;-webkit-overflow-scrolling:touch;}
.only-mob{display:none;}
.gcals>*{min-width:0;}
.switch{position:relative;width:44px;height:26px;border-radius:99px;background:${t.border};border:none;cursor:pointer;flex-shrink:0;transition:background .2s;padding:0;}
.switch::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.3);transition:transform .2s;}
.switch.on{background:var(--accent);}
.switch.on::after{transform:translateX(18px);}
.btn:disabled{cursor:default;}
.hoy-row{display:flex;align-items:center;gap:12px;padding:11px 12px 11px 17px;border-radius:14px;background:${t.card};border:1px solid ${t.border};position:relative;overflow:hidden;}
.hoy-row::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--mc,${t.border});}
.hoy-check{width:30px;height:30px;border-radius:50%;border:2px solid ${t.border};background:transparent;display:grid;place-items:center;cursor:pointer;color:transparent;flex-shrink:0;transition:all .15s;padding:0;}
button.hoy-check:hover,button.hoy-check:active{border-color:var(--ok-fg);color:var(--ok-fg);background:var(--ok-bg);}
.inp.err{border-color:var(--danger-fg)!important;box-shadow:0 0 0 3px color-mix(in srgb,var(--danger-fg) 18%,transparent);}
.fld-err{color:var(--danger-fg);font-size:11.5px;font-weight:600;margin-top:4px;}
.ag-grp{display:flex;align-items:center;gap:8px;margin:18px 2px 8px;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.07em;color:${t.text3};}
.ag-grp:first-child{margin-top:4px;}
.ag-grp i{font-style:normal;font-size:11px;background:${t.hover};color:${t.text4};padding:1px 8px;border-radius:99px;letter-spacing:0;}
.ag-list{display:flex;flex-direction:column;gap:10px;}
.ag-card{position:relative;overflow:hidden;background:${t.card};border:1px solid ${t.border};border-radius:16px;padding:13px 14px 11px 18px;transition:box-shadow .15s,transform .15s;}
.ag-card:hover{box-shadow:0 6px 18px rgba(15,23,42,.08);}
.ag-card::before{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;background:var(--mc);}
.ag-top{display:flex;gap:12px;align-items:flex-start;cursor:pointer;}
.ag-title{font-weight:700;font-size:15px;color:${t.text};line-height:1.3;margin-top:5px;word-break:break-word;}
.ag-det{font-size:12.5px;color:${t.text3};margin-top:3px;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
.ag-date{flex-shrink:0;text-align:center;border-radius:12px;padding:6px 11px;min-width:74px;}
.ag-date b{display:block;font-size:13px;font-weight:800;line-height:1.2;}
.ag-date span{display:block;font-size:10.5px;opacity:.8;margin-top:1px;white-space:nowrap;}
.ag-bot{display:flex;align-items:center;gap:8px;margin-top:11px;padding-top:10px;border-top:1px dashed ${t.border};flex-wrap:wrap;}
.ag-check{display:inline-flex;align-items:center;gap:8px;background:transparent;border:none;padding:4px 6px 4px 0;font-family:inherit;font-size:13px;font-weight:600;color:${t.text3};cursor:pointer;min-height:34px;}
.ag-box{width:22px;height:22px;border-radius:7px;border:2px solid ${t.border};display:grid;place-items:center;color:#fff;flex-shrink:0;transition:all .12s;}
button.ag-check:hover .ag-box{border-color:var(--ok-fg);}
.ag-check.on{color:var(--ok-fg);}
.ag-check.on .ag-box{background:var(--ok-fg);border-color:var(--ok-fg);}
.ag-check.fija{cursor:default;color:var(--danger-fg);}
.ag-check.fija .ag-box{background:var(--danger-fg);border-color:var(--danger-fg);opacity:.85;}
.est-chip{border:1px solid ${t.border};background:transparent;color:${t.text3};border-radius:99px;padding:5px 12px;font-size:12px;font-weight:600;cursor:pointer;font-family:inherit;display:inline-flex;align-items:center;gap:5px;min-height:30px;}
.ag-act{margin-left:auto;display:flex;gap:2px;align-items:center;}
.seg-ic{display:inline-flex;vertical-align:-3px;margin-right:6px;}
@media (max-width:760px){.only-mob{display:block;}}
.mat-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;}
.mat-card{position:relative;overflow:hidden;cursor:pointer;padding:14px 14px 13px 18px;transition:transform .15s,box-shadow .15s;}
.mat-card:hover{transform:translateY(-2px);}
.mat-card::before{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;background:var(--mc);}
.mat-avg{font-family:'DM Mono',monospace;font-weight:800;font-size:24px;line-height:1;}
.mat-bar{height:6px;border-radius:99px;background:${t.hover};overflow:hidden;margin-top:10px;}
.mat-bar>i{display:block;height:100%;border-radius:99px;background:var(--mc);}
.nota-list{display:flex;flex-direction:column;gap:8px;}
.nota-item{display:flex;align-items:center;gap:12px;padding:12px 13px 12px 15px;border-radius:14px;background:${t.card};border:1px solid ${t.border};position:relative;overflow:hidden;}
.nota-item::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--mc);}
.nota-big{min-width:46px;height:46px;padding:0 8px;border-radius:13px;display:grid;place-items:center;font-family:'DM Mono',monospace;font-weight:800;font-size:19px;flex-shrink:0;}
.saving-dot{width:7px;height:7px;border-radius:50%;background:#10B981;display:inline-block;animation:pulse 1.5s infinite;}

/* Modales (en el celular se muestran como hoja desde abajo) */
.modal-bg{position:fixed;inset:0;background:rgba(8,12,24,.55);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);z-index:999;display:flex;align-items:center;justify-content:center;padding:16px;animation:fadeIn .15s ease;}
.modal{background:${t.card};border:1px solid ${t.border};border-radius:22px;padding:22px;width:100%;max-height:90vh;overflow-y:auto;box-shadow:0 24px 60px rgba(0,0,0,.3);animation:popIn .18s ease;}

/* Pantalla de login / carga */
.login-wrap{min-height:100vh;min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(900px 500px at 12% -10%,rgba(99,102,241,.28),transparent 60%),radial-gradient(700px 480px at 100% 110%,rgba(168,85,247,.22),transparent 60%),${t.bg};}
.login-card{width:100%;max-width:400px;background:${t.card};border:1px solid ${t.border};border-radius:26px;box-shadow:0 24px 70px rgba(30,27,75,.2);padding:40px 32px 28px;text-align:center;animation:popIn .3s ease;}
.login-logo{width:64px;height:64px;border-radius:20px;margin:0 auto 18px;box-shadow:0 12px 28px rgba(79,70,229,.38);}
.login-title{font-size:28px;font-weight:800;letter-spacing:-.03em;color:${t.text};}
.login-sub{font-size:14px;color:${t.text3};line-height:1.55;margin:8px 0 28px;}
.login-google{width:100%;display:flex;align-items:center;justify-content:center;gap:10px;padding:13px 20px;font-size:14px;background:${t.card};color:${t.text};border-color:${t.border2};box-shadow:0 1px 2px rgba(16,24,40,.06);}
.login-google:hover{background:${t.hover};}
.login-foot{margin-top:22px;font-size:11.5px;color:${t.text4};display:flex;gap:6px;align-items:center;justify-content:center;line-height:1.4;}
.load-box{display:flex;flex-direction:column;align-items:center;gap:12px;color:${t.text3};font-size:13px;padding:48px 0;text-align:center;}
.spinner{width:28px;height:28px;border-radius:50%;border:3px solid ${t.border2};border-top-color:var(--accent);animation:spin .8s linear infinite;display:inline-block;}

/* Animaciones */
@keyframes pulse{0%,100%{opacity:1;}50%{opacity:.25;}}
@keyframes spin{to{transform:rotate(360deg);}}
@keyframes fadeIn{from{opacity:0;}to{opacity:1;}}
@keyframes popIn{from{opacity:0;transform:translateY(8px) scale(.98);}to{opacity:1;transform:none;}}
@keyframes sheetUp{from{transform:translateY(40px);opacity:.6;}to{transform:none;opacity:1;}}
@keyframes pageIn{from{opacity:0;transform:translateY(6px);}to{opacity:1;transform:none;}}
.page-body>*{animation:pageIn .28s ease;}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;}}

@media(max-width:1100px){
  .gkpi{grid-template-columns:repeat(3,1fr);}
}
@media(max-width:768px){
  .sidebar{transform:translateX(-100%);box-shadow:none;width:272px;padding-top:calc(18px + env(safe-area-inset-top,0px));}
  .sidebar.open{transform:translateX(0);box-shadow:0 0 60px rgba(0,0,0,.35);}
  .overlay.open{display:block;}
  .main-wrap{margin-left:0;}
  .topbar{display:flex;}
  .page-body{padding:calc(68px + env(safe-area-inset-top,0px)) 14px calc(92px + env(safe-area-inset-bottom,0px));}
  .bottom-nav{display:block;}
  .g2,.gcals,.gasist{grid-template-columns:1fr;}
  .gkpi{grid-template-columns:repeat(2,1fr);gap:10px;}
  .gkpi>*:last-child:nth-child(odd){grid-column:1/-1;}
  .sec-title{font-size:20px;gap:10px;}
  .sec-ic{width:32px;height:32px;border-radius:10px;}
  .sec-sub{font-size:13px;margin-bottom:16px;}
  .card{padding:14px;border-radius:16px;}
  .btn{padding:9px 12px;font-size:12.5px;min-height:38px;}
  th,td{padding:8px 8px;font-size:12px;}
  .hm{display:none!important;}
  .only-desk{display:none!important;}
  .cal-bar select{flex:1 1 calc(50% - 4px)!important;min-width:0!important;}
  .cal-bar .btn{flex:1 1 auto;white-space:nowrap;justify-content:center;}
  .inp{padding:10px 12px;font-size:16px;}
  .rw{gap:8px;}
  .lbl{font-size:10px;}
  .hero{padding:18px 18px;border-radius:20px;}
  .hero-hello{font-size:21px;}
  .kpi{padding:13px 13px;}
  .modal-bg{align-items:flex-end;padding:0;}
  .modal{max-width:none!important;border-radius:24px 24px 0 0;border-bottom:none;max-height:92vh;max-height:92dvh;padding:20px 18px calc(24px + env(safe-area-inset-bottom,0px));animation:sheetUp .24s cubic-bezier(.2,.8,.2,1);}
  .modal::before{content:"";display:block;width:40px;height:4px;border-radius:99px;background:${t.border2};margin:-8px auto 14px;}
}
@media print{
  .sidebar,.topbar,.bottom-nav,.overlay{display:none!important;}
  .main-wrap{margin-left:0;}
  .page-body{padding:0;max-width:none;}
  .card{box-shadow:none;}
}
`;

// ════════════════════════════════════════════════════════════════════════════
// LOGIN
// ════════════════════════════════════════════════════════════════════════════
function LoginScreen({ onLogin, loading }) {
  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="brand-logo login-logo"><Icon name="cap" size={32} stroke={1.7}/></div>
        <div className="login-title">EduTrack</div>
        <div className="login-sub">Tu gestor escolar personal. Notas, agenda y asistencia en un solo lugar, sincronizado en todos tus dispositivos.</div>
        {loading
          ? <div className="load-box" style={{padding:"10px 0"}}><span className="spinner"/>Iniciando sesión…</div>
          : <button className="btn login-google" onClick={onLogin}>
              <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.16C6.51 42.68 14.62 48 24 48z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.16C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.33 2.56 13.22l7.98 6.16C12.43 13.72 17.74 9.5 24 9.5z"/></svg>
              Ingresar con Google
            </button>
        }
        <div className="login-foot"><Icon name="cloud" size={14}/> Tus datos se guardan en tu cuenta y también funcionan sin conexión.</div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// ROOT
// ════════════════════════════════════════════════════════════════════════════
// Atajos: solo actúan si no estás escribiendo y no hay un modal abierto
const teclaLibre = (e) => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return false;
  const el = e.target, tag = el?.tagName;
  if (tag==="INPUT"||tag==="TEXTAREA"||tag==="SELECT"||el?.isContentEditable) return false;
  if (document.querySelector(".modal-bg")) return false;
  return true;
};

export default function App() {
  const [user,         setUser]         = useState(null);
  const [authLoading,  setAuthLoading]  = useState(true);
  const [loginLoading, setLoginLoading] = useState(false);
  const [glob,         setGlob]         = useState({ config: INIT.config, enlaces: [], bultos: [] });   // datos globales
  const [ciclos,       setCiclos]       = useState([]);                                     // ["2026","2027"]
  const [cicloActivo,  setCicloActivo]  = useState(null);
  const [cycle,        setCycle]        = useState(CICLO_VACIO);                            // datos del ciclo activo
  const [cycleReady,   setCycleReady]   = useState(false);
  const [saving,       setSaving]       = useState(false);
  const [online,       setOnline]       = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  // Si se entra escaneando una etiqueta (?bulto=…) se abre directo su ficha en Archivo
  const [bultoAbierto, setBultoAbierto] = useState(() => new URLSearchParams(window.location.search).get("bulto"));
  const [tab,          setTab]          = useState(bultoAbierto ? "archivo" : "hoy");
  const [sideOpen,     setSideOpen]     = useState(false);
  const [darkPref]                      = useState(() => { try { return localStorage.getItem("et_dark") === "1"; } catch(_) { return false; } });

  // Refs: última versión de los datos + escrituras pendientes (guardado con debounce)
  const cycleRef = useRef(CICLO_VACIO);
  const globRef  = useRef({ config: INIT.config, enlaces: [], bultos: [] });
  const pend     = useRef({});        // { cycle: {anio, data}, glob: {...} }
  const timer    = useRef(null);
  const migrando = useRef(false);

  // ── Hooks SIEMPRE arriba, antes de cualquier return ──
  useEffect(() => onAuthStateChanged(auth, u => { setUser(u); setAuthLoading(false); }), []);

  // Manejar resultado del redirect (solo mobile)
  useEffect(() => {
    getRedirectResult(auth).then(result => {
      if (result?.user) setUser(result.user);
    }).catch(() => {}); // ignorar errores silenciosamente
  }, []);

  // Quita ?bulto=… de la dirección para que al recargar no vuelva a abrir la ficha
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("bulto")) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  // Documento raíz: lista de ciclos, ciclo activo, configuración y enlaces
  useEffect(() => {
    if (!user) return;
    const rootRef = doc(db, "usuarios", user.uid);
    return onSnapshot(rootRef, { includeMetadataChanges: true }, snap => {
      const d = snap.exists() ? snap.data() : null;
      if (!d || !Array.isArray(d.ciclos) || d.ciclos.length === 0) {
        // Usuario nuevo o datos del formato anterior: se prepara/migra la estructura,
        // pero solo con datos confirmados por el servidor (nunca desde la caché offline).
        if (!snap.metadata.fromCache && !migrando.current) {
          migrando.current = true;
          prepararEstructura(user, d).catch(e => { console.error(e); migrando.current = false; });
        }
        return;
      }
      const lista = [...d.ciclos].sort();
      setCiclos(lista);
      setCicloActivo(lista.includes(d.cicloActivo) ? d.cicloActivo : lista[lista.length - 1]);
      if (!pend.current.glob) {
        const g = { config: { ...INIT.config, ...(d.config || {}) }, enlaces: d.enlaces || [], bultos: d.bultos || [] };
        globRef.current = g; setGlob(g);
      }
    }, err => console.error(err));
  }, [user]);

  // Datos del ciclo activo
  useEffect(() => {
    if (!user || !cicloActivo) return;
    setCycleReady(false);
    const ref = doc(db, "usuarios", user.uid, "ciclos", cicloActivo);
    return onSnapshot(ref, { includeMetadataChanges: true }, snap => {
      if (snap.exists()) {
        if (!pend.current.cycle) { const c = pickCiclo(snap.data()); cycleRef.current = c; setCycle(c); }
        setCycleReady(true);
      } else if (!snap.metadata.fromCache) {
        // Ciclo listado pero sin documento (no debería pasar): se crea vacío
        const c = pickCiclo({}); cycleRef.current = c; setCycle(c); setCycleReady(true);
        setDoc(ref, c).catch(console.error);
      }
    }, err => console.error(err));
  }, [user, cicloActivo]);

  // Guardado: junta los cambios y escribe 0,9 s después del último
  const flush = useCallback(() => {
    clearTimeout(timer.current); timer.current = null;
    const p = pend.current; pend.current = {};
    if (!user || (!p.cycle && !p.glob)) return Promise.resolve();
    const tareas = [];
    if (p.cycle) tareas.push(setDoc(doc(db, "usuarios", user.uid, "ciclos", p.cycle.anio), p.cycle.data));
    if (p.glob)  tareas.push(setDoc(doc(db, "usuarios", user.uid), p.glob, { merge: true }));
    return Promise.all(tareas)
      .catch(e => { console.error(e); avisar(`No se pudo guardar (${e?.code || "error"}). Revisá tu conexión.`); })
      .then(() => { if (!pend.current.cycle && !pend.current.glob) setSaving(false); });
  }, [user]);

  // Confirma una escritura contra el servidor: avisa si tarda, si falla o si por fin se guardó
  const confirmar = useCallback((promesa, okMsg, errMsg) => {
    let tarda = false;
    setSaving(true);
    const aviso = setTimeout(() => {
      tarda = true;
      avisar(!navigator.onLine
        ? "Sin conexión: el cambio quedó en el dispositivo y se enviará cuando vuelva internet. No borres los datos del navegador hasta entonces."
        : persistenciaCaida
        ? "Todavía sin confirmar. Tenés EduTrack abierto en otra pestaña o ventana: cerrala y no recargues hasta que se guarde."
        : "Todavía sin confirmar (¿poca señal?). No cierres ni recargues hasta que aparezca “guardado”.");
    }, 6000);
    promesa
      .then(() => { clearTimeout(aviso); if (tarda) avisar(okMsg, true); })
      .catch(e => { clearTimeout(aviso); console.error(e); avisar(`${errMsg} (${e?.code || "error"}). Se deshizo el cambio.`); })
      .then(() => { if (!pend.current.cycle && !pend.current.glob) setSaving(false); });
  }, []);

  // Si otra pestaña tiene la app abierta, los cambios sin confirmar se pierden al recargar
  useEffect(() => {
    const t = setTimeout(() => { if (persistenciaCaida) avisar("EduTrack está abierto en otra pestaña o ventana. Cerrá la otra para que no se pierdan cambios al recargar."); }, 2500);
    return () => clearTimeout(t);
  }, []);

  const queue = useCallback((parte, payload) => {
    pend.current = { ...pend.current, [parte]: payload };
    setSaving(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 900);
  }, [flush]);

  // Si la pestaña se oculta o se cierra, guardar lo pendiente de inmediato
  useEffect(() => {
    const alOcultar = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener("pagehide", flush);
    return () => { document.removeEventListener("visibilitychange", alOcultar); window.removeEventListener("pagehide", flush); };
  }, [flush]);

  // Atajos globales + Enter guarda en el modal abierto
  const [showAyuda, setShowAyuda] = useState(false);
  useEffect(() => {
    const h = (e) => {
      if (e.key === "Enter" && !e.defaultPrevented) {
        const bgs = document.querySelectorAll(".modal-bg");
        if (!bgs.length) return;
        const el = e.target, tipo = el?.type;
        const ok = (el?.tagName==="INPUT" && tipo!=="checkbox" && tipo!=="button") || e.ctrlKey || e.metaKey;
        const btn = bgs[bgs.length-1].querySelector("[data-enter]");
        if (ok && btn && !btn.disabled) { e.preventDefault(); btn.click(); }
        return;
      }
      if (!teclaLibre(e)) return;
      if (e.key === "?") { e.preventDefault(); setShowAyuda(true); return; }
      const dest = {h:"hoy",c:"calificaciones",p:"promedios",a:"agenda",m:"materias"}[e.key.toLowerCase()];
      if (dest) { e.preventDefault(); setTab(dest); setSideOpen(false); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // Esc cierra el modal abierto (el de más arriba), igual que tocar afuera
  useEffect(() => {
    const h = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const bgs = document.querySelectorAll(".modal-bg");
      if (bgs.length) { e.preventDefault(); bgs[bgs.length-1].click(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  // Conexión: avisa al perder/recuperar internet
  useEffect(() => {
    const on  = () => { setOnline(true);  avisar("Volvió la conexión. Se sincronizan tus cambios.", true); };
    const off = () => { setOnline(false); avisar("Sin conexión. Podés seguir usando la app: se guarda en el dispositivo y se sincroniza al volver."); };
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  // Service worker: guarda la app en el dispositivo para que abra sin conexión (solo en la versión publicada)
  useEffect(() => {
    if (import.meta.env?.PROD && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(e => console.warn("Service worker:", e));
    }
  }, []);

  // upd(clave, valor): las claves globales (config, enlaces) van al documento raíz;
  // todo lo demás se guarda en el ciclo activo.
  const upd = useCallback((key, val) => {
    if (GLOBAL_KEYS.includes(key)) {
      if (key === "config") { const { anio, ...resto } = val || {}; val = resto; }  // el año sale del ciclo activo
      const next = { ...globRef.current, [key]: val };
      globRef.current = next; setGlob(next);
      queue("glob", next);
    } else {
      const next = { ...cycleRef.current, [key]: val };
      cycleRef.current = next; setCycle(next);
      queue("cycle", { anio: cicloActivo, data: next });
    }
  }, [queue, cicloActivo]);

  // Datos "planos" para las pantallas (igual que antes), con el año tomado del ciclo activo
  const data = useMemo(() => ({
    ...cycle,
    config: { ...glob.config, anio: cicloActivo || anioActual() },
    enlaces: glob.enlaces,
  }), [cycle, glob, cicloActivo]);

  // ── Notificaciones del navegador ──────────────────────────────────────────
  const pedirPermiso = useCallback(async () => {
    if (!("Notification" in window)) return;
    if (Notification.permission === "default") {
      await Notification.requestPermission();
    }
  }, []);

  const enviarNotif = useCallback((titulo, cuerpo, icono="🎓") => {
    if (!("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    try {
      new Notification(`${icono} ${titulo}`, {
        body: cuerpo,
        icon: "/icon-192.png",
      });
    } catch(e) { console.log("Notif error:", e); }
  }, []);

  // Pedir permiso al loguearse
  useEffect(() => { if (user) pedirPermiso(); }, [user]);

  // Revisar notificaciones una vez al día (al abrir la app)
  // FIX: solo marcar como revisado DESPUÉS de que el permiso esté concedido
  useEffect(() => {
    if (!user || !data.agenda || !data.materias) return;
    if (Notification.permission !== "granted") return;

    const todayStr = today();
    const lastCheck = localStorage.getItem("et_notif_check");
    if (lastCheck === todayStr) return;

    const pendientes = (data.agenda || []).filter(a => a.estado === "Pendiente");
    const getNomMat  = id => (data.materias||[]).find(m=>m.id===id)?.nombre || "";
    const enDias = n => {
      const d = new Date();
      d.setDate(d.getDate()+n);
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    };

    let enviadas = 0;

    [0,1,2,3].forEach(n => {
      const fecha = enDias(n);
      const msgs = {
        0: (a) => [`¡Hoy! ${a.tipo}: ${a.titulo}`,         `${getNomMat(a.materiaId)} · ¡Es hoy!`],
        1: (a) => [`Mañana: ${a.tipo} de ${getNomMat(a.materiaId)}`, `"${a.titulo}" es mañana. ¡Preparate!`],
        2: (a) => [`En 2 días: ${a.tipo}`,                  `"${a.titulo}" — ${getNomMat(a.materiaId)}`],
        3: (a) => [`En 3 días: ${a.tipo}`,                  `"${a.titulo}" se acerca. Empezá a prepararte.`],
      };
      pendientes.filter(a=>a.fecha===fecha).forEach(a => {
        const [tit, cuerpo] = msgs[n](a);
        enviarNotif(tit, cuerpo, a.tipo==="Evaluación"?"📝":"✏️");
        enviadas++;
      });
    });

    // Marcar como revisado hoy (aunque no haya notificaciones que mandar)
    localStorage.setItem("et_notif_check", todayStr);

  }, [user, data.agenda, data.materias, enviarNotif]);

  const {materias,agenda,asistencia,asistenciaMateria,trimestres,diasEspeciales,config,objetivos,enlaces,horario,profesores,recuperatorios} = data;
  // "Trabajo Práctico" y "TP" son lo mismo: se unifican como "TP" (también en notas ya guardadas)
  const calificaciones = useMemo(() => (data.calificaciones||[]).map(c =>
    /^trabajos?\s+pr[aá]cticos?$/i.test((c.tipo||"").trim()) ? {...c, tipo:"TP"} : c), [data.calificaciones]);
  // Hasta que cargan los datos de la cuenta se usa la última preferencia guardada en este dispositivo
  const darkMode = cicloActivo ? !!config?.darkMode : darkPref;
  const tema = darkMode ? DARK : LIGHT;
  useEffect(() => {
    if (cicloActivo) { try { localStorage.setItem("et_dark", config?.darkMode ? "1" : "0"); } catch(_) {} }
  }, [cicloActivo, config?.darkMode]);

  const redondearMedio = (v) => Math.ceil(v * 2) / 2;

  // Estado de un trimestre de una materia:
  //  vacio | curso (trimestre abierto, promedio provisorio) | aprobado (>= 6)
  //  ep (cerrado con < 6, sin recuperatorio aprobado) | recuperado (la nota del recuperatorio reemplaza al promedio)
  const notasTri = useCallback((matId, t) => (calificaciones||[]).filter(c =>
    c.materiaId===matId &&
    c.valor!=="PENDIENTE" &&
    !isNaN(Number(c.valor)) &&
    c.valor?.trim() !== "" &&
    (t===null||c.trimestre===t)
  ).map(c=>Number(c.valor)), [calificaciones]);

  const infoTri = useCallback((matId, t) => {
    const mat = (materias||[]).find(m=>m.id===matId);
    const recs = (recuperatorios||[]).filter(r=>r.materiaId===matId && r.trimestre===t)
      .sort((a,b)=>(a.fecha||"").localeCompare(b.fecha||""));
    if (mat?.escala === "literal") return {base:null, final:null, estado:"vacio", recs};
    const ns = notasTri(matId, t);
    const base = ns.length ? redondearMedio(ns.reduce((a,b)=>a+b,0)/ns.length) : null;
    if (base === null) return {base, final:null, estado:"vacio", recs};
    if (!(trimestres||[])[t-1]?.cerrado) return {base, final:base, estado:"curso", recs};
    if (base >= 6) return {base, final:base, estado:"aprobado", recs};
    const ok = recs.find(r=>Number(r.nota) >= 6);
    return ok ? {base, final:Number(ok.nota), estado:"recuperado", recs} : {base, final:base, estado:"ep", recs};
  }, [materias, recuperatorios, trimestres, notasTri]);

  const promedioMat = useCallback((matId, tri=null) => {
    const mat = (materias||[]).find(m=>m.id===matId);
    if (mat?.escala === "literal") return null;
    if (tri !== null) return infoTri(matId, tri).final;
    // Anual: promedio de las notas finales de cada trimestre (sin redondear)
    const ps = [1,2,3].map(t=>infoTri(matId,t).final).filter(v=>v!==null);
    if (ps.length) return ps.reduce((a,b)=>a+b,0)/ps.length;
    const ns = notasTri(matId, null);   // notas sin trimestre asignado (datos viejos)
    return ns.length ? ns.reduce((a,b)=>a+b,0)/ns.length : null;
  }, [materias, infoTri, notasTri]);

  const promedioGeneral = useMemo(() => {
    const ps = (materias||[]).map(m=>promedioMat(m.id)).filter(v=>v!==null);
    return ps.length ? (ps.reduce((a,b)=>a+b,0)/ps.length).toFixed(2) : "—";
  }, [materias,promedioMat]);

  const colMat = useCallback(id => (materias||[]).find(m=>m.id===id)?.color||"#94A3B8", [materias]);
  const nomMat = useCallback(id => (materias||[]).find(m=>m.id===id)?.nombre||"—", [materias]);

  const login = async () => {
    setLoginLoading(true);
    try {
      const basicProvider = new GoogleAuthProvider();
      basicProvider.setCustomParameters({ prompt: "select_account" });
      await signInWithPopup(auth, basicProvider);
    } catch(e) {
      console.error(e);
      if (e.code === "auth/cancelled-popup-request" || e.code === "auth/popup-closed-by-user") {
        // Usuario cerró el popup — no es error real
      } else {
        // Limpiar estado de auth corrupto y reintentar
        try { await auth.signOut(); } catch(_) {}
        alert("Error al iniciar sesión. Recargá la página e intentá de nuevo.");
      }
    }
    setLoginLoading(false);
  };

  const conectarCalendar = () => {
    const CLIENT_ID = "1067611331264-jfv5akl8l4cvq6r07hk98kont3r6sone.apps.googleusercontent.com";
    const iniciar = () => {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: "https://www.googleapis.com/auth/calendar.events",
        callback: (response) => {
          if (response.access_token) {
            localStorage.setItem("gcal_token", response.access_token);
            alert("✅ Google Calendar conectado correctamente.");
          } else {
            alert("No se pudo conectar. Intentá de nuevo.");
          }
        },
      });
      client.requestAccessToken();
    };

    if (window.google?.accounts?.oauth2) {
      iniciar();
    } else {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.onload = iniciar;
      document.head.appendChild(script);
    }
  };
  const logout = async () => { if(window.confirm("¿Cerrar sesión?")) await signOut(auth); };
  const toggleDark = () => upd("config", {...config, darkMode: !darkMode});

  // ── Gestión de ciclos lectivos ──
  const cambiarCiclo = (anio) => {
    if (!user || anio === cicloActivo || !ciclos.includes(anio)) return;
    flush();   // asegura que lo pendiente se guarde en el ciclo de origen
    setDoc(doc(db, "usuarios", user.uid), { cicloActivo: anio }, { merge: true }).catch(console.error);
    setCicloActivo(anio);
    setSideOpen(false);
  };

  // Devuelve un texto de error, o null si se creó bien
  const crearCiclo = (anio, copiar) => {
    anio = String(anio).trim();
    if (!esAnio(anio))         return "Ingresá un año de 4 dígitos (ej: 2027).";
    if (ciclos.includes(anio)) return `El ciclo ${anio} ya existe.`;
    flush();
    const actual = cycleRef.current;
    const nuevo  = pickCiclo({});
    nuevo.materias = copiar ? clone(actual.materias || []) : [];
    if (copiar) { nuevo.profesores = clone(actual.profesores || []); nuevo.horario = clone(actual.horario || []); }
    const lista = [...ciclos, anio].sort();
    const batch = writeBatch(db);
    batch.set(doc(db, "usuarios", user.uid, "ciclos", anio), nuevo);
    batch.set(doc(db, "usuarios", user.uid), { ciclos: lista, cicloActivo: anio }, { merge: true });
    confirmar(batch.commit(), `Ciclo ${anio} guardado ✓`, `No se pudo crear el ciclo ${anio}`);
    setCiclos(lista); setCicloActivo(anio);
    return null;
  };

  const eliminarCiclo = (anio) => {
    if (anio === cicloActivo || ciclos.length <= 1 || !ciclos.includes(anio)) return;
    const lista = ciclos.filter(c => c !== anio);
    const batch = writeBatch(db);
    batch.delete(doc(db, "usuarios", user.uid, "ciclos", anio));
    batch.set(doc(db, "usuarios", user.uid), { ciclos: lista }, { merge: true });
    confirmar(batch.commit(), `Ciclo ${anio} eliminado ✓`, `No se pudo eliminar el ciclo ${anio}`);
    setCiclos(lista);
  };

  // Resetea SOLO el ciclo activo (los demás ciclos no se tocan)
  const resetCiclo = () => {
    const nd = pickCiclo({});
    cycleRef.current = nd; setCycle(nd);
    queue("cycle", { anio: cicloActivo, data: nd });
  };

  // ── Returns condicionales DESPUÉS de todos los hooks ──
  if (authLoading || (user && !cicloActivo)) return (
    <>
      <style>{makeCSS(tema, darkMode)}</style>
      <div className="login-wrap" style={{fontFamily:"'DM Sans','Segoe UI',sans-serif"}}>
        <div className="load-box">
          <div className="brand-logo" style={{width:52,height:52,borderRadius:16}}><Icon name="cap" size={26} stroke={1.7}/></div>
          <span className="spinner"/>
          <div>Cargando EduTrack…</div>
          <div style={{fontSize:11,color:tema.text4}}>Si tarda mucho, revisá tu conexión.</div>
        </div>
      </div>
    </>
  );

  if (!user) return (
    <div style={{fontFamily:"'DM Sans','Segoe UI',sans-serif"}}>
      <style>{makeCSS(tema, darkMode)}</style>
      <LoginScreen onLogin={login} loading={loginLoading}/>
    </div>
  );

  const PAGES = [
    {id:"hoy",icon:"home",label:"Hoy"},
    {id:"dashboard",icon:"dashboard",label:"Resumen"},
    {id:"materias",icon:"book",label:"Materias"},
    {id:"calificaciones",icon:"chart",label:"Calificaciones"},
    {id:"promedios",icon:"award",label:"Promedios"},
    {id:"agenda",icon:"calendar",label:"Agenda"},
    {id:"asistencia",icon:"userCheck",label:"Asistencia"},
    {id:"profesores",icon:"users",label:"Profesores"},
    {id:"horario",icon:"clock",label:"Horario"},
    {id:"estadisticas",icon:"trending",label:"Estadísticas"},
    {id:"informes",icon:"file",label:"Informes"},
    {id:"archivo",icon:"folder",label:"Archivo"},
    {id:"configuracion",icon:"sliders",label:"Configuración"},
  ];
  const BOT = [
    {id:"hoy",icon:"home",label:"Hoy"},
    {id:"calificaciones",icon:"chart",label:"Notas"},
    {id:"agenda",icon:"calendar",label:"Agenda"},
    {id:"informes",icon:"file",label:"Informes"},
    {id:"estadisticas",icon:"trending",label:"Stats"},
  ];
  const go = id => { setTab(id); setSideOpen(false); };
  const curPage = PAGES.find(p=>p.id===tab);
  const sp = {materias,calificaciones,agenda,asistencia,asistenciaMateria,trimestres,diasEspeciales,config,objetivos,enlaces,horario,profesores,recuperatorios,upd,promedioMat,infoTri,colMat,nomMat,tema};

  const hoyAnio      = Number(anioActual());
  const cicloVigente = ciclos.includes(anioActual()) ? anioActual() : ciclos[ciclos.length - 1];
  const viendoViejo  = Number(cicloActivo) < hoyAnio && cicloVigente !== cicloActivo;

  return (
    <div style={{fontFamily:"'DM Sans','Segoe UI',sans-serif",background:tema.bg,minHeight:"100vh",color:tema.text}}>
      <style>{makeCSS(tema, darkMode)}</style>
      <div className={`overlay${sideOpen?" open":""}`} onClick={()=>setSideOpen(false)}/>
      {showAyuda&&(
        <div className="modal-bg" onClick={()=>setShowAyuda(false)}>
          <div className="modal" style={{maxWidth:420}} onClick={e=>e.stopPropagation()}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
              <div style={{fontWeight:800,fontSize:16,color:tema.text}}>Atajos de teclado</div>
              <button className="icon-btn" aria-label="Cerrar" onClick={()=>setShowAyuda(false)}><Icon name="x" size={16}/></button>
            </div>
            {[
              ["Ir a",[["H","Hoy"],["C","Calificaciones"],["P","Promedios"],["A","Agenda"],["M","Materias"]]],
              ["En Calificaciones",[["N","Nueva nota"],["L","Carga masiva (varias notas)"],["1 · 2 · 3","Trimestre"],["0","Todos los trimestres"]]],
              ["En Agenda",[["N","Nuevo ítem"],["V","Lista / calendario"]]],
              ["Al editar",[["Enter","Guardar"],["Ctrl + Enter","Guardar (también en cuadros de texto)"],["Esc","Cerrar"]]],
            ].map(([tit,fil])=>(
              <div key={tit} style={{marginBottom:12}}>
                <div style={{fontSize:11,fontWeight:700,letterSpacing:.5,textTransform:"uppercase",color:tema.text3,marginBottom:6}}>{tit}</div>
                {fil.map(([k,d])=>(
                  <div key={k+d} style={{display:"flex",alignItems:"center",gap:10,padding:"4px 0",fontSize:13.5,color:tema.text}}>
                    <kbd style={{minWidth:34,textAlign:"center",padding:"2px 8px",borderRadius:7,border:`1px solid ${tema.border}`,background:tema.hover,fontFamily:"inherit",fontSize:12,fontWeight:700}}>{k}</kbd>{d}
                  </div>
                ))}
              </div>
            ))}
            <div style={{fontSize:12,color:tema.text3}}>No funcionan mientras escribís en un campo.</div>
          </div>
        </div>
      )}

      {/* Sidebar */}
      <nav className={`sidebar${sideOpen?" open":""}`}>
        <div className="brand">
          <div className="brand-logo"><Icon name="cap" size={20}/></div>
          <div style={{minWidth:0}}>
            <div className="brand-name">EduTrack</div>
            <div className="brand-sub">{config?.alumno}</div>
          </div>
        </div>

        <div className="ciclo-box">
          <label className="lbl" htmlFor="sel-ciclo" style={{display:"flex",alignItems:"center",gap:6}}>
            <Icon name="folder" size={12}/> Ciclo lectivo
          </label>
          <select id="sel-ciclo" className="inp" style={{fontWeight:700}} value={cicloActivo} onChange={e=>cambiarCiclo(e.target.value)}>
            {ciclos.map(c=><option key={c} value={c}>{c}{Number(c)<hoyAnio?" (anterior)":""}</option>)}
          </select>
        </div>

        {PAGES.map(p=>(
          <button key={p.id} className={`nav-item${tab===p.id?" active":""}`} onClick={()=>go(p.id)}>
            <Icon name={p.icon} size={18}/>{p.label}
          </button>
        ))}

        <div className="side-foot">
          {!online ? <div className="saving-row" style={{color:"var(--warn-fg)"}}><Icon name="cloud" size={12}/>Sin conexión</div> : saving&&<div className="saving-row"><span className="saving-dot"/>Guardando…</div>}
          <button className="only-desk" onClick={()=>setShowAyuda(true)} style={{background:"none",border:"none",cursor:"pointer",fontFamily:"inherit",fontSize:11.5,color:tema.text3,padding:"0 2px 8px",textAlign:"left"}}>Tecla <b>?</b> = atajos de teclado</button>
          <div className="user-card">
            <Avatar user={user} size={32}/>
            <div style={{flex:1,minWidth:0}}>
              <div className="user-name">{user.displayName?.split(" ")[0] || "Usuario"}</div>
              <div className="user-sub"><Icon name="cloud" size={11}/> {online?"Sincronizado":"Sin conexión"}</div>
            </div>
            <button className="icon-btn" title={darkMode?"Modo claro":"Modo oscuro"} aria-label="Cambiar tema" onClick={toggleDark}><Icon name={darkMode?"sun":"moon"} size={16}/></button>
            <button className="icon-btn" title="Cerrar sesión" aria-label="Cerrar sesión" onClick={logout}><Icon name="logout" size={16}/></button>
          </div>
        </div>
      </nav>

      {/* Topbar mobile */}
      <header className="topbar">
        <button className="icon-btn" aria-label="Menú" onClick={()=>setSideOpen(s=>!s)}><Icon name="menu" size={20}/></button>
        <span className="topbar-title"><Icon name={curPage?.icon} size={17}/> {curPage?.label}</span>
        <span className="topbar-ciclo">{cicloActivo}</span>
        {!online ? <span className="chip" style={{background:"var(--warn-bg)",color:"var(--warn-fg)",fontSize:11}}>Sin conexión</span> : saving&&<span className="saving-dot"/>}
        <button className="icon-btn" aria-label="Cambiar tema" onClick={toggleDark}><Icon name={darkMode?"sun":"moon"} size={18}/></button>
        <Avatar user={user} size={30} onClick={()=>setSideOpen(true)}/>
      </header>

      {/* Main */}
      <main className="main-wrap">
        <div className="page-body" key={cicloActivo}>
          {viendoViejo&&(
            <div className="banner-ciclo">
              <Icon name="folder" size={16}/> Estás viendo el ciclo {cicloActivo} (anterior).
              <button className="btn btn-ghost" onClick={()=>cambiarCiclo(cicloVigente)}>Ir al ciclo {cicloVigente}</button>
            </div>
          )}
          {!cycleReady ? (
            <div className="load-box"><span className="spinner"/>Cargando ciclo {cicloActivo}…</div>
          ) : (<>
            {tab==="hoy"            && <Hoy {...sp} go={go}/>}
            {tab==="dashboard"      && <Dashboard      {...sp} promedioGeneral={promedioGeneral}/>}
            {tab==="materias"       && <Materias        materias={materias} calificaciones={calificaciones} agenda={agenda} trimestres={trimestres} upd={v=>upd("materias",v)} promedioMat={promedioMat} colMat={colMat} nomMat={nomMat} tema={tema}/>}
            {tab==="calificaciones" && <Calificaciones  {...sp} go={go}/>}
            {tab==="promedios"      && <Promedios       {...sp} go={go}/>}
            {tab==="agenda"         && <Agenda          {...sp}/>}
            {tab==="asistencia"     && <Asistencia      materias={materias} asistencia={asistencia} asistenciaMateria={asistenciaMateria} upd={upd} tema={tema}/>}
            {tab==="profesores"     && <Profesores      {...sp}/>}
            {tab==="horario"        && <Horario         {...sp}/>}
            {tab==="estadisticas"   && <Estadisticas    {...sp} promedioGeneral={promedioGeneral} calificaciones={calificaciones} config={config}/>}
            {tab==="informes"       && <Informes        {...sp} promedioGeneral={promedioGeneral} />}
            {tab==="archivo"        && <Archivo bultos={glob.bultos} materias={materias} cicloActivo={cicloActivo} upd={upd}
                                          abierto={bultoAbierto} setAbierto={setBultoAbierto} tema={tema} Icon={Icon} avisar={avisar}/>}
            {tab==="configuracion"  && <Configuracion   {...sp} user={user} conectarCalendar={conectarCalendar}
                                          ciclos={ciclos} cicloActivo={cicloActivo}
                                          onCambiar={cambiarCiclo} onCrear={crearCiclo} onEliminar={eliminarCiclo} onReset={resetCiclo}/>}
          </>)}
        </div>
      </main>

      {/* Bottom nav */}
      <nav className="bottom-nav">
        <div className="bn-inner">
          {BOT.map(p=>(
            <button key={p.id} className={`bn-item${tab===p.id?" active":""}`} onClick={()=>go(p.id)}>
              <span className="bn-ic"><Icon name={p.icon} size={20}/></span>{p.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// HOY
// ════════════════════════════════════════════════════════════════════════════
function Hoy({materias,agenda,horario,diasEspeciales,config,upd,colMat,nomMat,go,tema:t}) {
  const [ahora,setAhora] = useState(()=>new Date());
  useEffect(()=>{ const i=setInterval(()=>setAhora(new Date()),60000); return ()=>clearInterval(i); },[]);
  const hoyStr  = today();
  const hora    = ahora.getHours();
  const saludo  = hora<12?"Buenos días":hora<19?"Buenas tardes":"Buenas noches";
  const nombre  = (config?.alumno||"").trim().split(" ")[0];
  const fechaTxt= (f=>f.charAt(0).toUpperCase()+f.slice(1))(ahora.toLocaleDateString("es-AR",{weekday:"long",day:"numeric",month:"long"}));
  const diaNom  = ["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"][ahora.getDay()];
  const nowMin  = ahora.getHours()*60+ahora.getMinutes();
  const toMin   = h => { const [a,b]=(h||"0:0").split(":").map(Number); return a*60+(b||0); };
  const clases  = (horario||[]).filter(h=>h.dia===diaNom).sort((a,b)=>(a.horaInicio||"").localeCompare(b.horaInicio||""));
  const sigIdx  = clases.findIndex(c=>toMin(c.horaInicio)>nowMin);
  const esp     = (diasEspeciales||[]).find(d=>d.fecha===hoyStr);
  const diff    = a => Math.round((new Date(a.fecha+"T00:00")-new Date(hoyStr+"T00:00"))/864e5);
  const pend    = (agenda||[]).filter(a=>a.estado==="Pendiente" && !(a.tipo==="Evaluación"&&diff(a)<0)).sort((a,b)=>a.fecha.localeCompare(b.fecha));
  const grupos  = [
    ["Atrasadas",    pend.filter(a=>diff(a)<0),  true],
    ["Para hoy",     pend.filter(a=>diff(a)===0)],
    ["Para mañana",  pend.filter(a=>diff(a)===1)],
  ].filter(g=>g[1].length>0);
  const semana  = pend.filter(a=>diff(a)>=2&&diff(a)<=7);
  const hecho   = a => upd("agenda",(agenda||[]).map(x=>x.id===a.id?{...x,estado:x.tipo==="Tarea"?"Completado":"Entregado"}:x));
  const tipoC   = a => a.tipo==="Evaluación"?{bg:"var(--danger-bg)",c:"var(--danger-fg)"}:a.tipo==="TP"?{bg:"var(--warn-bg)",c:"var(--warn-fg)"}:{bg:"var(--ok-bg)",c:"var(--ok-fg)"};
  const diaCorto= a => new Date(a.fecha+"T00:00").toLocaleDateString("es-AR",{weekday:"short",day:"numeric"}).replace(".","");
  const totalHoy= grupos.reduce((n,g)=>n+g[1].length,0);

  const fila = (a,atrasada) => (
    <div key={a.id} className="hoy-row" style={{"--mc":colMat(a.materiaId)}}>
      {a.tipo!=="Evaluación"
        ? <button className="hoy-check" aria-label="Marcar como hecha" title="Marcar como hecha" onClick={()=>hecho(a)}><Icon name="check" size={16}/></button>
        : <span className="hoy-check" style={{borderStyle:"dashed",cursor:"default",color:"var(--danger-fg)",borderColor:"var(--danger-bd)"}}><Icon name="alert" size={14}/></span>}
      <div style={{flex:1,minWidth:0}} onClick={()=>go("agenda")}>
        <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}>
          <span className="badge" style={{background:tipoC(a).bg,color:tipoC(a).c}}>{a.tipo}</span>
          <span style={{fontSize:12,color:t.text3,fontWeight:600}}>{nomMat(a.materiaId)}</span>
        </div>
        <div style={{fontWeight:700,fontSize:14,color:t.text,marginTop:3,lineHeight:1.3,wordBreak:"break-word"}}>{a.titulo}</div>
      </div>
      {atrasada&&<span style={{fontSize:11,fontWeight:700,color:"var(--danger-fg)",whiteSpace:"nowrap"}}>Hace {-diff(a)} {-diff(a)===1?"día":"días"}</span>}
    </div>
  );

  return (
    <div>
      <div style={{marginBottom:16}}>
        <div style={{fontSize:12,fontWeight:700,color:t.text3,letterSpacing:".05em",textTransform:"uppercase"}}>{fechaTxt}</div>
        <div style={{fontSize:26,fontWeight:800,letterSpacing:"-.02em",color:t.text,lineHeight:1.15,marginTop:2}}>{saludo}{nombre?`, ${nombre}`:""}</div>
        {esp&&<div className="info-box" style={{marginTop:10}}>{esp.desc||esp.tipo}</div>}
      </div>

      <div className="ag-grp" style={{marginTop:0}}>Clases de hoy<i>{clases.length}</i></div>
      {(horario||[]).length===0
        ? <div className="card" style={{textAlign:"center",padding:"20px 14px",color:t.text3,fontSize:13}}>
            Todavía no cargaste tu horario.
            <div><button className="btn btn-ghost" style={{marginTop:10}} onClick={()=>go("horario")}>Cargar horario</button></div>
          </div>
        : clases.length===0
          ? <div className="card" style={{textAlign:"center",padding:"18px 14px",color:t.text3,fontSize:13}}>{esp?"Hoy no hay clases.":`No tenés clases el ${diaNom.toLowerCase()}.`}</div>
          : <div className="ag-list">
              {clases.map((c,i)=>{
                const ini=toMin(c.horaInicio), fin=toMin(c.horaFin);
                const ahoraC = ini<=nowMin && nowMin<fin;
                const pasada = fin<=nowMin;
                return (
                  <div key={c.id} className="hoy-row" style={{"--mc":colMat(c.materiaId),opacity:pasada?.5:1}}>
                    <div style={{textAlign:"center",minWidth:46,fontFamily:"'DM Mono',monospace",fontSize:11,color:t.text3,lineHeight:1.35}}>
                      <b style={{display:"block",fontSize:14,color:t.text}}>{c.horaInicio}</b>{c.horaFin}
                    </div>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontWeight:700,fontSize:14,color:t.text}}>{nomMat(c.materiaId)}</div>
                      {c.aula&&<div style={{fontSize:12,color:t.text3,marginTop:1}}>Aula {c.aula}</div>}
                    </div>
                    {ahoraC&&<span className="badge" style={{background:"var(--accent)",color:"#fff"}}>En curso</span>}
                    {!ahoraC&&i===sigIdx&&<span className="badge" style={{background:"var(--info-bg)",color:"var(--info-fg)"}}>Siguiente</span>}
                  </div>
                );
              })}
            </div>}

      <div className="ag-grp">Pendiente<i>{totalHoy}</i></div>
      {totalHoy===0&&(
        <div className="card" style={{textAlign:"center",padding:"26px 16px",color:t.text3}}>
          <div style={{display:"inline-grid",placeItems:"center",width:44,height:44,borderRadius:13,background:"var(--ok-bg)",color:"var(--ok-fg)",marginBottom:8}}><Icon name="check" size={22}/></div>
          <div style={{fontWeight:700,color:t.text,fontSize:15}}>Nada urgente</div>
          <div style={{fontSize:12.5,marginTop:3}}>No tenés tareas para hoy ni para mañana.</div>
        </div>
      )}
      {grupos.map(([lbl,items,atr])=>(
        <div key={lbl} style={{marginBottom:10}}>
          <div style={{fontSize:11,fontWeight:800,letterSpacing:".06em",textTransform:"uppercase",color:atr?"var(--danger-fg)":t.text4,margin:"2px 2px 6px"}}>{lbl}</div>
          <div className="ag-list">{items.map(a=>fila(a,atr))}</div>
        </div>
      ))}

      {semana.length>0&&(<>
        <div className="ag-grp">Esta semana<i>{semana.length}</i></div>
        <div className="ag-list">
          {semana.map(a=>(
            <div key={a.id} className="hoy-row" style={{"--mc":colMat(a.materiaId),cursor:"pointer"}} onClick={()=>go("agenda")}>
              <div style={{minWidth:46,textAlign:"center",fontSize:12,fontWeight:700,color:t.text2,textTransform:"capitalize",lineHeight:1.25}}>{diaCorto(a)}</div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontWeight:700,fontSize:14,color:t.text,lineHeight:1.3}}>{a.titulo}</div>
                <div style={{fontSize:12,color:t.text3,marginTop:1}}>{nomMat(a.materiaId)}</div>
              </div>
              <span className="badge" style={{background:tipoC(a).bg,color:tipoC(a).c}}>{a.tipo}</span>
            </div>
          ))}
        </div>
      </>)}

      <div style={{marginTop:16}}>
        <button className="btn btn-ghost" onClick={()=>go("agenda")}><span className="seg-ic"><Icon name="calendar" size={15}/></span>Ver agenda completa</button>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// DASHBOARD
// ════════════════════════════════════════════════════════════════════════════
function Dashboard({materias,calificaciones,agenda,asistencia,promedioGeneral,promedioMat,colMat,nomMat,config,enlaces,trimestres,horario,diasEspeciales,tema:t}) {
  const mot    = MOTIVATIONS[new Date().getDay()%MOTIVATIONS.length];
  const inasT  = Math.round((asistencia||[]).reduce((acc,a)=>acc+valorFalta(a),0)*100)/100;
  const tard   = (asistencia||[]).filter(a=>a.tipo==="tardanza").length;
  const pct    = Math.max(0,(180-inasT)/180*100).toFixed(1);
  const rendC  = promedioGeneral>=8?"#10B981":promedioGeneral>=6?"#F59E0B":"#EF4444";
  const proxEv = [...(agenda||[])].filter(a=>a.fecha>=today()&&a.estado!=="Evaluado").sort((a,b)=>a.fecha.localeCompare(b.fecha)).slice(0,3);

  // Saludo según hora
  const hora    = new Date().getHours();
  const saludo  = hora<12?"Buenos días":hora<19?"Buenas tardes":"Buenas noches";
  const emojiH  = hora<12?"☀️":hora<19?"🌤️":"🌙";
  const nombre  = config?.alumno||"Estudiante";
  const fechaHoy= new Date().toLocaleDateString("es-AR",{weekday:"long",day:"numeric",month:"long"});

  // Trimestre actual y countdown
  const triActual = (() => {
    const hoy = today();
    // Buscar el trimestre cuyo rango incluye hoy, o el próximo
    const encontrado = (trimestres||[]).find(tr => tr.inicio && tr.fin && hoy >= tr.inicio && hoy <= tr.fin);
    if (encontrado) return encontrado;
    // Si no estamos en ninguno, devolver el próximo que no haya terminado
    return (trimestres||[]).find(tr => tr.fin && hoy < tr.fin) || null;
  })();
  const diasParaFin = triActual?.fin
    ? Math.ceil((new Date(triActual.fin+"T00:00") - new Date()) / 86400000)
    : null;
  const mensajeTri = diasParaFin === null ? null
    : diasParaFin <= 0  ? "¡Trimestre finalizado! 🎉"
    : diasParaFin <= 7  ? "¡Falta muy poco! 💪"
    : diasParaFin <= 20 ? "¡A ponerse las pilas! 📚"
    : diasParaFin <= 40 ? "Vas bien, seguí así 👍"
    : "Tiempo de sobra, aprovechalo ✨";

  return (
    <div>
      {/* Encabezado */}
      <div className="hero">
        <div style={{position:"relative",zIndex:1}}>
          <div className="hero-hello">{saludo}, {nombre} {emojiH}</div>
          <div className="hero-date">{fechaHoy} · Ciclo {config?.anio}</div>
          {config?.motivacion&&<div className="hero-quote"><Icon name="sparkles" size={15}/><span>{mot}</span></div>}
        </div>
      </div>

      {/* KPIs */}
      <div className="gkpi" style={{marginBottom:16}}>
        <KPI label="Promedio" value={promedioGeneral} color={rendC} sub="general anual" big icon="award" tema={t}/>
        <KPI label="Asistencia" value={`${pct}%`} color="var(--accent)" sub={`${inasT} inasist.`} icon="userCheck" tema={t}/>
        <KPI label="Tardanzas" value={tard} color="var(--warn-fg)" sub="registradas" icon="clock" tema={t}/>
        <KPI label="Materias" value={(materias||[]).length} color="#8B5CF6" sub="activas" icon="book" tema={t}/>
        <KPI label="Pendientes" value={(agenda||[]).filter(a=>a.estado==="Pendiente").length} color="#EF4444" sub="sin entregar" icon="list" tema={t}/>
      </div>

      {/* Versículo */}
      <div style={{background:"linear-gradient(135deg,var(--violet-bg),var(--info-bg))",border:"1.5px solid var(--violet-bd)",borderRadius:12,padding:"12px 16px",marginBottom:16}}>
        <div style={{fontSize:12,color:"var(--violet-fg)",fontWeight:700,marginBottom:4,letterSpacing:".03em"}}>✝️ 1 Timoteo 4:12</div>
        <div style={{fontSize:13,color:"var(--violet-fg)",fontStyle:"italic",lineHeight:1.6}}>
          "Y no dejes que nadie te menosprecie por ser joven. Enseña a los creyentes con tu vida: con tu palabra, con tu conducta, con amor, con fe y con integridad."
        </div>
      </div>

      {/* Tabla de fechas de trimestres */}
      {(trimestres||[]).some(tr=>tr.inicio||tr.fin)&&(
        <div className="card" style={{marginBottom:14}}>
          <div style={{fontWeight:700,fontSize:13,color:t.text,marginBottom:10}}><span style={{display:"inline-flex",verticalAlign:"-3px",marginRight:7,color:"var(--accent)"}}><Icon name="calendar" size={15}/></span>Fechas del año</div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:6}}>
            {(trimestres||[]).map((tr,i)=>(
              <div key={i} style={{background:t.hover,borderRadius:10,padding:"8px 10px",textAlign:"center"}}>
                <div style={{fontSize:9,fontWeight:700,color:t.text4,textTransform:"uppercase",letterSpacing:".04em",marginBottom:4}}>{TRI_LBL[i]}</div>
                {tr.inicio&&<div style={{fontSize:10,color:t.text2,fontFamily:"'DM Mono',monospace"}}>{fmtFull(tr.inicio)}</div>}
                {tr.inicio&&tr.fin&&<div style={{fontSize:9,color:t.text4,margin:"2px 0"}}>→</div>}
                {tr.fin&&<div style={{fontSize:10,color:t.text2,fontFamily:"'DM Mono',monospace"}}>{fmtFull(tr.fin)}</div>}
                {tr.cerrado&&<div style={{fontSize:9,color:"var(--ok-fg)",fontWeight:700,marginTop:3}}>✓ Cerrado</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Próximo feriado / día sin clase */}
      {(()=>{
        const hoy = today();
        const proximo = [...(diasEspeciales||[])]
          .filter(d=>d.fecha>hoy)
          .sort((a,b)=>a.fecha.localeCompare(b.fecha))[0];
        if (!proximo) return null;
        const diff = Math.round((new Date(proximo.fecha+"T00:00")-new Date(hoy+"T00:00"))/86400000);
        const emoji = proximo.tipo==="vacaciones"?"🏖️":proximo.tipo==="festivo"?"🎉":"📆";
        const label = proximo.tipo==="vacaciones"?"Vacaciones":proximo.tipo==="festivo"?"Día festivo":"Feriado";
        return (
          <div style={{background:"linear-gradient(135deg,var(--ok-bg),var(--ok-bg))",border:"1.5px solid var(--ok-bd)",borderRadius:12,padding:"10px 16px",marginBottom:14,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}>
            <div>
              <div style={{fontSize:11,fontWeight:700,color:"var(--ok-fg)",textTransform:"uppercase",letterSpacing:".04em"}}>
                {emoji} Próximo {label}
              </div>
              <div style={{fontSize:13,fontWeight:600,color:"var(--text)",marginTop:2}}>
                {proximo.desc||label} — {fmtFull(proximo.fecha)}
              </div>
            </div>
            <div style={{textAlign:"center",flexShrink:0}}>
              <div style={{fontSize:28,fontWeight:800,fontFamily:"'DM Mono',monospace",color:"var(--ok-fg)",lineHeight:1}}>{diff}</div>
              <div style={{fontSize:10,color:"var(--ok-fg)",fontWeight:600}}>días</div>
            </div>
          </div>
        );
      })()}
      {diasParaFin !== null && (
        <div style={{
          background: diasParaFin<=7
            ? "linear-gradient(135deg,var(--danger-bg),var(--warn-bg))"
            : diasParaFin<=20
            ? "linear-gradient(135deg,var(--warn-bg),var(--warn-bg))"
            : "linear-gradient(135deg,var(--ok-bg),var(--info-bg))",
          border: `1.5px solid ${diasParaFin<=7?"var(--danger-bd)":diasParaFin<=20?"var(--warn-bd)":"var(--ok-bd)"}`,
          borderRadius:14, padding:"14px 18px", marginBottom:16,
          display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:10,
        }}>
          <div>
            <div style={{fontSize:12,fontWeight:700,color:t.text3,textTransform:"uppercase",letterSpacing:".05em",marginBottom:3}}>
              Trimestre actual
            </div>
            <div style={{fontSize:13,fontWeight:600,color:t.text2}}>
              {mensajeTri}
            </div>
            <div style={{fontSize:11,color:t.text3,marginTop:2}}>
              Termina el {new Date(triActual.fin+"T00:00").toLocaleDateString("es-AR",{day:"numeric",month:"long",year:"numeric"})}
            </div>
          </div>
          <div style={{textAlign:"center"}}>
            <div style={{
              fontSize:36, fontWeight:800, fontFamily:"'DM Mono',monospace",
              color: diasParaFin<=7?"var(--danger-fg)":diasParaFin<=20?"var(--warn-fg)":"var(--ok-fg)",
              lineHeight:1,
            }}>{diasParaFin}</div>
            <div style={{fontSize:11,color:t.text3,fontWeight:600}}>días</div>
          </div>
        </div>
      )}

      {/* Widget HOY */}
      {(()=>{
        const hoy = today();
        const dowJS = new Date().getDay(); // 0=dom, 6=sab
        const esFinDeSemana = dowJS === 0 || dowJS === 6;
        const todayN = DIAS[dowJS - 1] || null;

        // Verificar si es feriado/asueto
        const diaEsp = (diasEspeciales||[]).find(d => d.fecha === hoy);
        const esFeriado = !!diaEsp;

        // Si es fin de semana y no hay eventos, no mostrar nada
        if (esFinDeSemana && !esFeriado) return null;

        const bloquesHoy = !esFinDeSemana && !esFeriado
          ? [...(horario||[])].filter(h=>h.dia===todayN).sort((a,b)=>a.horaInicio?.localeCompare(b.horaInicio))
          : [];
        const evHoy = (agenda||[]).filter(a=>a.fecha===hoy&&a.estado!=="Evaluado");

        // Si es feriado, mostrar card especial
        if (esFeriado) return (
          <div className="card" style={{marginBottom:14,background:"linear-gradient(135deg,var(--warn-bg),var(--warn-bg))",border:"1.5px solid var(--warn-bd)"}}>
            <div style={{display:"flex",alignItems:"center",gap:10}}>
              <span style={{fontSize:24}}>
                {diaEsp.tipo==="vacaciones"?"🏖️":diaEsp.tipo==="festivo"?"🎉":"🗓️"}
              </span>
              <div>
                <div style={{fontWeight:700,fontSize:14,color:"var(--warn-fg)"}}>
                  {diaEsp.tipo==="vacaciones"?"Vacaciones":diaEsp.tipo==="festivo"?"Día Festivo":"Feriado"}{diaEsp.desc?` — ${diaEsp.desc}`:""}
                </div>
                <div style={{fontSize:12,color:"var(--warn-fg)"}}>No hay clases hoy</div>
              </div>
            </div>
            {evHoy.length>0&&(
              <div style={{marginTop:10,paddingTop:10,borderTop:"1.5px solid var(--warn-bd)"}}>
                <div style={{fontSize:11,color:"var(--warn-fg)",fontWeight:600,marginBottom:6}}>Igual hay entregas programadas:</div>
                {evHoy.map(ev=>(
                  <div key={ev.id} style={{fontSize:12,color:"var(--warn-fg)",display:"flex",alignItems:"center",gap:6,marginBottom:3}}>
                    <span>{ev.tipo==="Evaluación"?"📝":"📋"}</span>
                    <span>{ev.titulo} — {nomMat(ev.materiaId)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );

        // Si no hay clases ni eventos, no mostrar widget
        if (bloquesHoy.length===0&&evHoy.length===0) return null;

        const ahoraMin = new Date().getHours()*60+new Date().getMinutes();
        const toMin = h => { if(!h) return 0; const [hh,mm]=h.split(":"); return Number(hh)*60+Number(mm||0); };

        return (
          <div className="card" style={{marginBottom:14}}>
            <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:12}}><span style={{display:"inline-flex",verticalAlign:"-3px",marginRight:7,color:"var(--accent)"}}><Icon name="calendar" size={15}/></span>Hoy — {todayN}</div>
            <div style={{display:"flex",flexDirection:"column",gap:6}}>
              {bloquesHoy.map(b=>{
                const inicio=toMin(b.horaInicio), fin=toMin(b.horaFin);
                const enCurso=ahoraMin>=inicio&&ahoraMin<fin;
                const evMat=(agenda||[]).filter(a=>a.fecha===hoy&&a.materiaId===b.materiaId&&a.estado!=="Evaluado");
                return (
                  <div key={b.id} style={{
                    display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderRadius:10,
                    background:enCurso?colMat(b.materiaId)+"22":t.hover,
                    border:enCurso?`1.5px solid ${colMat(b.materiaId)}`:`1.5px solid ${t.border}`,
                  }}>
                    <div style={{width:3,height:36,borderRadius:99,background:colMat(b.materiaId),flexShrink:0}}/>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:12,fontWeight:700,color:t.text}}>{nomMat(b.materiaId)}</div>
                      <div style={{fontSize:10,color:t.text3,fontFamily:"'DM Mono',monospace"}}>{b.horaInicio} – {b.horaFin}{b.aula?` · Aula ${b.aula}`:""}</div>
                    </div>
                    {enCurso&&<span style={{fontSize:10,fontWeight:700,color:colMat(b.materiaId),background:colMat(b.materiaId)+"22",padding:"2px 8px",borderRadius:99,whiteSpace:"nowrap"}}>EN CURSO</span>}
                    {evMat.map(ev=>(
                      <span key={ev.id} style={{fontSize:10,fontWeight:700,color:"var(--danger-fg)",background:"var(--danger-bg)",padding:"2px 8px",borderRadius:99,whiteSpace:"nowrap"}}>
                        {ev.tipo==="Evaluación"?"📝":"📋"} {ev.tipo}
                      </span>
                    ))}
                  </div>
                );
              })}
              {evHoy.filter(ev=>!bloquesHoy.some(b=>b.materiaId===ev.materiaId)).map(ev=>(
                <div key={ev.id} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderRadius:10,background:"var(--danger-bg)",border:"1.5px solid var(--danger-bd)"}}>
                  <span style={{fontSize:16}}>{ev.tipo==="Evaluación"?"📝":"📋"}</span>
                  <div>
                    <div style={{fontSize:12,fontWeight:700,color:"var(--danger-fg)"}}>{ev.titulo}</div>
                    <div style={{fontSize:10,color:"#EF4444"}}>{nomMat(ev.materiaId)} · {ev.tipo}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      <div className="g2" style={{marginBottom:14}}>
        <div className="card">
          <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:12}}><span style={{display:"inline-flex",verticalAlign:"-3px",marginRight:7,color:"var(--accent)"}}><Icon name="chart" size={15}/></span>Promedios por Materia</div>
          {(materias||[]).map(m=>{
            const v=promedioMat(m.id);
            return (
              <div key={m.id} style={{marginBottom:8}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                  <span style={{fontSize:12,fontWeight:500,color:t.text2}}>{m.nombre}</span>
                  <span style={{fontSize:12,fontWeight:700,color:v?m.color:t.text4,fontFamily:"'DM Mono',monospace"}}>{v?fmtP(v):"—"}</span>
                </div>
                <div style={{height:5,background:t.hover,borderRadius:99}}>
                  <div style={{width:`${v?v/10*100:0}%`,height:"100%",borderRadius:99,background:m.color,transition:"width .4s"}}/>
                </div>
              </div>
            );
          })}
        </div>
        <div className="card">
          <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:12}}><span style={{display:"inline-flex",verticalAlign:"-3px",marginRight:7,color:"var(--accent)"}}><Icon name="calendar" size={15}/></span>Próximas Entregas</div>
          {proxEv.length===0&&<div style={{color:t.text4,fontSize:13}}>Sin entregas próximas 🎉</div>}
          {proxEv.map(ev=>{
            const hoyStr = today();
            const manStr = manana();
            const diff = ev.fecha === hoyStr ? 0 : ev.fecha === manStr ? 1
              : Math.round((new Date(ev.fecha+"T00:00") - new Date(hoyStr+"T00:00")) / 86400000);
            const urg=diff<=2;
            return (
              <div key={ev.id} style={{display:"flex",gap:10,alignItems:"center",padding:"9px 0",borderBottom:`1px solid ${t.border}`}}>
                <div style={{width:34,height:34,borderRadius:9,background:colMat(ev.materiaId)+"22",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontSize:16}}>
                  {ev.tipo==="Evaluación"?"📝":ev.tipo==="TP"?"📋":"✏️"}
                </div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:12,fontWeight:600,color:t.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{ev.titulo||ev.tipo}</div>
                  <div style={{fontSize:11,color:t.text3}}>{nomMat(ev.materiaId)} · {fmtFull(ev.fecha)}</div>
                </div>
                <span style={{fontSize:11,fontWeight:700,color:urg?"var(--danger-fg)":t.text3,background:urg?"var(--danger-bg)":t.hover,padding:"3px 8px",borderRadius:99,whiteSpace:"nowrap"}}>
                  {diff===0?"Hoy":diff===1?"Mañana":`${diff}d`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="card" style={{marginBottom:14}}>
        <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:12}}><span style={{display:"inline-flex",verticalAlign:"-3px",marginRight:7,color:"var(--accent)"}}><Icon name="trending" size={15}/></span>Evolución Trimestral</div>
        <BarChart materias={(materias||[]).slice(0,6)} promedioMat={promedioMat} tema={t}/>
      </div>

      {/* Enlaces rápidos */}
      {(enlaces||[]).length>0&&(
        <div className="card">
          <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:12}}><span style={{display:"inline-flex",verticalAlign:"-3px",marginRight:7,color:"var(--accent)"}}><Icon name="link" size={15}/></span>Enlaces Rápidos</div>
          <div style={{display:"flex",flexWrap:"wrap",gap:10}}>
            {(enlaces||[]).map(e=>(
              <a key={e.id} href={e.url} target="_blank" rel="noopener noreferrer"
                style={{display:"flex",alignItems:"center",gap:8,background:t.hover,
                  border:`1.5px solid ${t.border}`,borderRadius:12,padding:"10px 16px",
                  textDecoration:"none",transition:"border .15s",cursor:"pointer"}}>
                <span style={{fontSize:22}}>{e.icono}</span>
                <span style={{fontSize:13,fontWeight:600,color:t.text}}>{e.nombre}</span>
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function KPI({label,value,color,sub,big,icon,tema:t}) {
  return (
    <div className="card kpi">
      <div className="kpi-top">
        <span className="kpi-label">{label}</span>
        {icon&&<span className="kpi-ic" style={{color,background:`color-mix(in srgb, ${color} 14%, transparent)`}}><Icon name={icon} size={15}/></span>}
      </div>
      <div className="kpi-val" style={{color,fontSize:big?32:26}}>{value}</div>
      <div className="kpi-sub">{sub||""}</div>
    </div>
  );
}

function BarChart({materias,promedioMat,tema:t}) {
  return (
    <div style={{overflowX:"auto"}}>
      <div style={{display:"flex",gap:8,alignItems:"flex-end",minWidth:280,paddingBottom:6}}>
        {materias.map(m=>(
          <div key={m.id} style={{flex:1,textAlign:"center"}}>
            <div style={{display:"flex",gap:3,alignItems:"flex-end",justifyContent:"center",height:80}}>
              {[1,2,3].map(t2=>{
                const v=promedioMat(m.id,t2);
                return <div key={t2} title={`${TRI_LBL[t2-1]}: ${v?fmtP(v):"—"}`}
                  style={{width:12,height:v?v/10*74:3,borderRadius:"3px 3px 0 0",background:v?m.color:t.hover,opacity:v?[1,.7,.45][t2-1]:1,transition:"height .4s"}}/>;
              })}
            </div>
            <div style={{fontSize:9,color:t.text3,marginTop:3,fontWeight:500}}>{m.nombre.substring(0,7)}</div>
          </div>
        ))}
      </div>
      <div style={{display:"flex",gap:10,fontSize:10,color:t.text4,marginTop:2}}>
        {[1,2,3].map((t2,i)=>(
          <div key={t2} style={{display:"flex",alignItems:"center",gap:3}}>
            <div style={{width:8,height:8,borderRadius:2,background:t.text4,opacity:[1,.7,.45][i]}}/>{TRI_LBL[i]}
          </div>
        ))}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// MATERIAS
// ════════════════════════════════════════════════════════════════════════════
function Materias({materias,calificaciones,agenda,trimestres,upd,promedioMat,colMat,nomMat,tema:t}) {
  const [form,setForm]=useState({nombre:"",color:COLORES[0],escala:"numerica"});
  const [edit,setEdit]=useState(null);
  const [vistaMateria,setVistaMateria]=useState(null); // id de materia en pantalla individual

  const save=()=>{
    if (!form.nombre.trim()) { avisar("Falta completar: nombre de la materia"); return; }
    if (edit) upd(materias.map(m=>m.id===edit?{...m,...form}:m));
    else upd([...materias,{id:uid(),nombre:form.nombre.trim(),color:form.color,escala:form.escala||"numerica"}]);
    setForm({nombre:"",color:COLORES[0],escala:"numerica"}); setEdit(null);
  };

  // ── Pantalla individual de materia ────────────────────────────────────────
  if (vistaMateria) {
    const m = (materias||[]).find(x=>x.id===vistaMateria);
    if (!m) { setVistaMateria(null); return null; }
    const cals = (calificaciones||[]).filter(c=>c.materiaId===m.id);
    const ultimas = [...cals].sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")).slice(0,5);
    const esNum = v => v!=="PENDIENTE"&&!isNaN(Number(v))&&v?.trim()!=="";
    const notaStyle = (valor) => {
      if (valor==="PENDIENTE") return {display:"inline-block",padding:"2px 8px",borderRadius:99,fontWeight:700,fontSize:12,background:"var(--warn-bg)",color:"var(--warn-fg)"};
      const n=Number(valor);
      return {display:"inline-block",padding:"2px 8px",borderRadius:99,fontWeight:700,fontSize:12,
        background:n>=7?"var(--ok-bg)":n>=6?"var(--warn-bg)":"var(--danger-bg)",
        color:n>=7?"var(--ok-fg)":n>=6?"var(--warn-fg)":"var(--danger-fg)"};
    };
    const agEvals = (agenda||[]).filter(a=>a.materiaId===m.id&&(a.tipo==="Evaluación"||a.tipo==="TP")).sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")).slice(0,5);
    return (
      <div>
        <button className="btn btn-ghost" style={{marginBottom:14,fontSize:13}} onClick={()=>setVistaMateria(null)}>← Volver a Materias</button>
        <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:18}}>
          <div style={{width:14,height:48,borderRadius:6,background:m.color,flexShrink:0}}/>
          <div>
            <div style={{fontWeight:800,fontSize:22,color:t.text}}>{m.nombre}</div>
            <div style={{fontSize:12,color:t.text4,marginTop:2}}>{m.escala==="literal"?"🔤 Escala literal":"🔢 Escala numérica"}</div>
          </div>
        </div>

        {/* Promedios por trimestre + anual */}
        {m.escala!=="literal"&&(
          <div className="card" style={{marginBottom:12}}>
            <div style={{fontWeight:700,fontSize:13,color:t.text,marginBottom:10}}><span style={{display:"inline-flex",verticalAlign:"-3px",marginRight:7,color:"var(--accent)"}}><Icon name="chart" size={15}/></span>Promedios</div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(100px,1fr))",gap:8}}>
              {[1,2,3].map(tri=>{
                const v=promedioMat(m.id,tri);
                return (
                  <div key={tri} style={{background:t.hover,borderRadius:10,padding:"10px 12px",textAlign:"center"}}>
                    <div style={{fontSize:10,color:t.text4,fontWeight:600,textTransform:"uppercase",letterSpacing:".04em",marginBottom:4}}>{TRI_LBL[tri-1]}</div>
                    <div style={{fontSize:22,fontWeight:800,fontFamily:"'DM Mono',monospace",color:v?v>=7?"var(--ok-fg)":v>=6?"var(--warn-fg)":"var(--danger-fg)":t.text4}}>
                      {v?fmtP(v):"—"}
                    </div>
                  </div>
                );
              })}
              <div style={{background:m.color+"22",borderRadius:10,padding:"10px 12px",textAlign:"center",border:`1.5px solid ${m.color}44`}}>
                <div style={{fontSize:10,color:t.text4,fontWeight:600,textTransform:"uppercase",letterSpacing:".04em",marginBottom:4}}>Anual</div>
                <div style={{fontSize:22,fontWeight:800,fontFamily:"'DM Mono',monospace",color:m.color}}>
                  {promedioMat(m.id)?fmtP(promedioMat(m.id)):"—"}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Últimas calificaciones */}
        <div className="card" style={{marginBottom:12}}>
          <div style={{fontWeight:700,fontSize:13,color:t.text,marginBottom:10,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <span>🗒 Últimas calificaciones</span>
            <span style={{fontSize:11,color:t.text4,fontWeight:400}}>({cals.length} total)</span>
          </div>
          {ultimas.length===0
            ? <div style={{color:t.text4,fontSize:12,textAlign:"center",padding:"12px 0"}}>Sin notas cargadas.</div>
            : <div style={{display:"flex",flexDirection:"column",gap:8}}>
                {ultimas.map(c=>(
                  <div key={c.id} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 10px",background:t.hover,borderRadius:9}}>
                    <span style={notaStyle(c.valor)}>{c.valor}</span>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:12,color:t.text,fontWeight:600}}>{c.desc||c.tipo||"—"}</div>
                      <div style={{fontSize:10,color:t.text4}}>{c.fecha?fmtFull(c.fecha):"—"} · {TRI_LBL[(c.trimestre||1)-1]}</div>
                      {c.obs&&<div style={{fontSize:11,color:t.text3,marginTop:3,whiteSpace:"pre-wrap"}}>{c.obs}</div>}
                    </div>
                    <span style={{fontSize:11,color:t.text4}}>{c.tipo}</span>
                  </div>
                ))}
              </div>
          }
        </div>

        {/* Evaluaciones recientes de agenda */}
        <div className="card">
          <div style={{fontWeight:700,fontSize:13,color:t.text,marginBottom:10}}><span style={{display:"inline-flex",verticalAlign:"-3px",marginRight:7,color:"var(--accent)"}}><Icon name="calendar" size={15}/></span>Evaluaciones en agenda</div>
          {agEvals.length===0
            ? <div style={{color:t.text4,fontSize:12,textAlign:"center",padding:"12px 0"}}>Sin evaluaciones en agenda.</div>
            : <div style={{display:"flex",flexDirection:"column",gap:8}}>
                {agEvals.map(a=>{
                  const tc=a.tipo==="Evaluación"?{bg:"var(--danger-bg)",c:"var(--danger-fg)"}:{bg:"var(--warn-bg)",c:"var(--warn-fg)"};
                  return (
                    <div key={a.id} style={{padding:"8px 10px",background:t.hover,borderRadius:9}}>
                      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:a.detalle?4:0}}>
                        <span style={{fontSize:11,padding:"2px 8px",borderRadius:99,background:tc.bg,color:tc.c,fontWeight:700}}>{a.tipo}</span>
                        <span style={{fontSize:12,color:t.text,fontWeight:600,flex:1}}>{a.titulo}</span>
                        <span style={{fontSize:10,color:t.text4}}>{a.fecha?fmtFull(a.fecha):"—"}</span>
                      </div>
                      {a.detalle&&<div style={{fontSize:11,color:t.text3,fontStyle:"italic",marginTop:2}}>📋 {a.detalle}</div>}
                    </div>
                  );
                })}
              </div>
          }
        </div>
      </div>
    );
  }

  // ── Vista lista de materias ───────────────────────────────────────────────
  return (
    <div>
      <div className="sec-title"><span className="sec-ic"><Icon name="book" size={19}/></span>Materias</div>
      <div className="sec-sub">Administrá tus materias, colores y tipo de calificación.</div>
      <div className="card" style={{marginBottom:14}}>
        <div style={{fontWeight:600,fontSize:13,marginBottom:10,color:t.text}}>{edit?"Editar":"Nueva"} materia</div>
        <div className="rw">
          <div style={{flex:1,minWidth:150}}>
            <div className="lbl">Nombre</div>
            <input className="inp" value={form.nombre} onChange={e=>setForm(f=>({...f,nombre:e.target.value}))} placeholder="Ej: Matemática" onKeyDown={e=>e.key==="Enter"&&save()}/>
          </div>
          <div>
            <div className="lbl">Escala</div>
            <div style={{display:"flex",gap:6}}>
              {["numerica","literal"].map(esc=>(
                <button key={esc} className={`btn ${form.escala===esc?"btn-primary":"btn-ghost"}`}
                  style={{padding:"7px 14px",fontSize:12}}
                  onClick={()=>setForm(f=>({...f,escala:esc}))}>
                  {esc==="numerica"?"Numérica":"Literal"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="lbl">Color</div>
            <div style={{display:"flex",gap:5,flexWrap:"wrap",maxWidth:240}}>
              {COLORES.map(c=>(
                <div key={c} onClick={()=>setForm(f=>({...f,color:c}))}
                  style={{width:20,height:20,borderRadius:5,background:c,cursor:"pointer",border:form.color===c?"3px solid var(--accent)":"3px solid transparent",transition:"border .1s"}}/>
              ))}
            </div>
          </div>
          <div style={{display:"flex",gap:8}}>
            <button className="btn btn-primary" onClick={save}>{edit?"Guardar":"Agregar"}</button>
            {edit&&<button className="btn btn-ghost" onClick={()=>{setEdit(null);setForm({nombre:"",color:COLORES[0],escala:"numerica"});}}>✕</button>}
          </div>
        </div>
        {form.escala==="literal"&&(
          <div style={{marginTop:10,padding:"8px 12px",background:t.hover,borderRadius:8,fontSize:12,color:t.text3}}>
            Las materias con escala literal (S, MB, B, R, I, etc.) <strong>no influyen en el promedio general</strong>.
          </div>
        )}
      </div>
      <div className="mat-grid">
        {(materias||[]).map(m=>{
          const prom = m.escala==="literal" ? null : promedioMat(m.id);
          const cals = (calificaciones||[]).filter(c=>c.materiaId===m.id);
          const pend = cals.filter(c=>c.valor==="PENDIENTE").length;
          const col  = prom==null ? t.text4 : prom>=7 ? "var(--ok-fg)" : prom>=6 ? "var(--warn-fg)" : "var(--danger-fg)";
          return (
            <div key={m.id} className="card mat-card" style={{"--mc":m.color}} onClick={()=>setVistaMateria(m.id)}>
              <div style={{display:"flex",alignItems:"flex-start",gap:8}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:14,color:t.text,lineHeight:1.25}}>{m.nombre}</div>
                  <div style={{fontSize:11,color:t.text4,marginTop:3}}>{m.escala==="literal"?"Escala literal":"Escala numérica"}</div>
                </div>
                <div style={{display:"flex",gap:2,margin:"-4px -6px 0 0"}}>
                  <button className="icon-btn" aria-label="Editar materia" title="Editar" style={{width:30,height:30}}
                    onClick={e=>{e.stopPropagation();setEdit(m.id);setForm({nombre:m.nombre,color:m.color,escala:m.escala||"numerica"});window.scrollTo({top:0,behavior:"smooth"});}}><Icon name="edit" size={14}/></button>
                  <button className="icon-btn" aria-label="Eliminar materia" title="Eliminar" style={{width:30,height:30,color:"var(--danger-fg)"}}
                    onClick={e=>{e.stopPropagation();upd(materias.filter(x=>x.id!==m.id));}}><Icon name="trash" size={14}/></button>
                </div>
              </div>
              <div style={{display:"flex",alignItems:"flex-end",justifyContent:"space-between",marginTop:12}}>
                <div>
                  <div className="mat-avg" style={{color:col}}>{m.escala==="literal"?"—":prom!=null?fmtP(prom):"—"}</div>
                  <div style={{fontSize:10,color:t.text4,marginTop:3,textTransform:"uppercase",letterSpacing:".04em",fontWeight:600}}>{m.escala==="literal"?"sin promedio":"promedio anual"}</div>
                </div>
                <div style={{textAlign:"right",fontSize:11,color:t.text3,lineHeight:1.5}}>
                  <div>{cals.length} {cals.length===1?"nota":"notas"}</div>
                  {pend>0&&<div style={{color:"var(--warn-fg)",fontWeight:600}}>{pend} pendiente{pend>1?"s":""}</div>}
                </div>
              </div>
              {m.escala!=="literal"&&<div className="mat-bar"><i style={{width:`${prom!=null?Math.min(100,prom*10):0}%`}}/></div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Rendimiento ─────────────────────────────────────────────────────────────
// Congelar: no vuelve a dibujar su contenido mientras no cambien las dependencias.
// Sirve para que escribir en un formulario no redibuje toda una lista larga.
const Congelar = memo(
  function Congelar({render}) { return render(); },
  (a, b) => a.deps.length === b.deps.length && a.deps.every((d, i) => Object.is(d, b.deps[i]))
);
// ¿Pantalla de celular? Así se dibuja solo la lista que corresponde (tarjetas o tabla), no las dos.
function useMovil() {
  const q = "(max-width: 760px)";
  const [m, setM] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q), h = () => setM(mq.matches);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, []);
  return m;
}

// ════════════════════════════════════════════════════════════════════════════
// PROMEDIOS — estado por trimestre, E.P. ("en proceso") y recuperatorios
// ════════════════════════════════════════════════════════════════════════════
function Promedios({materias,trimestres:triRaw,recuperatorios:recRaw,upd,infoTri,promedioMat,colMat,nomMat,go,tema:t}) {
  const trimestres = triRaw || INIT.trimestres;
  const recs       = recRaw || [];
  const [abiertos, setAbiertos] = useState({});
  const [modal,    setModal]    = useState(null);   // {id, materiaId, trimestre, fecha, nota, temas, obs}
  const [intento,  setIntento]  = useState(false);

  const fmtT = v => v==null ? "—" : Number.isInteger(v) ? String(v) : Number.isInteger(v*2) ? v.toFixed(1) : v.toFixed(2);
  const chipS = (bg,fg,extra) => ({display:"inline-block",minWidth:54,textAlign:"center",padding:"5px 11px",borderRadius:9,fontWeight:800,fontSize:14,fontFamily:"'DM Mono',monospace",background:bg,color:fg,whiteSpace:"nowrap",...extra});
  const chipNota = v => v>=6 ? chipS("var(--ok-bg)","var(--ok-fg)") : chipS("var(--danger-bg)","var(--danger-fg)");
  const lblS = {fontWeight:700,color:t.text3};

  const abrirModal = (materiaId, trimestre, r) => {
    setIntento(false);
    setModal(r ? {id:r.id,materiaId,trimestre,fecha:r.fecha||today(),nota:r.nota||"",temas:r.temas||"",obs:r.obs||""}
               : {id:null,materiaId,trimestre,fecha:today(),nota:"",temas:"",obs:""});
  };
  const cerrarModal = () => { setModal(null); setIntento(false); };

  const guardar = () => {
    const nota = String(modal.nota||"").trim().replace(",",".");
    const n = Number(nota);
    if (!modal.fecha && (nota===""||isNaN(n))) { setIntento(true); avisar("Falta completar: fecha, nota"); return; }
    if (!modal.fecha) { setIntento(true); avisar("Falta completar: fecha"); return; }
    if (nota==="") { setIntento(true); avisar("Falta completar: nota"); return; }
    if (isNaN(n) || n<1 || n>10) { setIntento(true); avisar("La nota tiene que ser un número de 1 a 10"); return; }
    const reg = {id:modal.id||uid(),materiaId:modal.materiaId,trimestre:modal.trimestre,fecha:modal.fecha,nota:String(n),temas:modal.temas.trim(),obs:modal.obs.trim()};
    upd("recuperatorios", modal.id ? recs.map(r=>r.id===modal.id?reg:r) : [...recs, reg]);
    setAbiertos(a=>({...a,[`${modal.materiaId}_${modal.trimestre}`]:true}));
    cerrarModal();
    avisar(n>=6 ? `¡Recuperado! ${nomMat(reg.materiaId)} pasa de E.P. a ${fmtT(n)}` : "Recuperatorio guardado. Sigue en E.P. hasta llegar a 6", n>=6);
  };
  const borrar = (r) => {
    if (!window.confirm("¿Eliminar este recuperatorio?")) return;
    upd("recuperatorios", recs.filter(x=>x.id!==r.id));
  };

  // Resumen general
  const filas = (materias||[]).map(m=>({m, lit:m.escala==="literal", anual:m.escala==="literal"?null:promedioMat(m.id), its:[3,2,1].map(n=>({n,it:infoTri(m.id,n)}))}));
  const anuales = filas.map(f=>f.anual).filter(v=>v!==null);
  const general = anuales.length ? anuales.reduce((a,b)=>a+b,0)/anuales.length : null;
  const totalEP = filas.reduce((a,f)=>a+f.its.filter(x=>x.it.estado==="ep").length,0);
  const totalRec = filas.reduce((a,f)=>a+f.its.filter(x=>x.it.estado==="recuperado").length,0);

  const matM = modal ? (materias||[]).find(m=>m.id===modal.materiaId) : null;

  return (
    <div>
      <div className="sec-title"><span className="sec-ic"><Icon name="award" size={19}/></span>Promedios</div>
      <div className="sec-sub">El promedio de cada trimestre, como en la plataforma del colegio. Al cerrar un trimestre, las materias con menos de 6 pasan a E.P. hasta que registres un recuperatorio aprobado.</div>

      <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",marginBottom:14}}>
        {general!==null&&<span className="chip" style={{background:t.hover,color:t.text,fontSize:12.5,padding:"5px 12px"}}>Promedio general <strong style={{fontFamily:"'DM Mono',monospace"}}>{fmtT(general)}</strong></span>}
        {totalEP>0&&<span className="chip" style={{background:"var(--danger-bg)",color:"var(--danger-fg)",fontSize:12.5,padding:"5px 12px"}}>{totalEP} {totalEP===1?"trimestre en E.P.":"trimestres en E.P."}</span>}
        {totalRec>0&&<span className="chip" style={{background:"var(--ok-bg)",color:"var(--ok-fg)",fontSize:12.5,padding:"5px 12px"}}>{totalRec} {totalRec===1?"recuperado":"recuperados"}</span>}
        <span style={{flex:1}}/>
        {[0,1,2].map(i=>(
          <span key={i} className="chip" style={{background:trimestres[i]?.cerrado?"var(--warn-bg)":t.hover,color:trimestres[i]?.cerrado?"var(--warn-fg)":t.text3}}>
            {i+1}° {trimestres[i]?.cerrado?"cerrado":"abierto"}
          </span>
        ))}
        {go&&<button className="btn btn-ghost" style={{padding:"5px 12px",fontSize:12}} onClick={()=>go("calificaciones")}>Cerrar trimestre en Calificaciones</button>}
      </div>

      {filas.length===0&&<div className="card" style={{textAlign:"center",color:t.text4}}>Todavía no hay materias.</div>}

      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(300px,1fr))",gap:14,alignItems:"start"}}>
        {filas.map(({m,lit,anual,its})=>(
          <div key={m.id} className="card" style={{padding:0,overflow:"hidden"}}>
            <div style={{padding:"14px 18px",background:t.hover,borderLeft:`5px solid ${m.color}`,fontWeight:800,fontSize:15,color:t.text}}>{m.nombre}</div>

            {lit ? (
              <div style={{padding:"14px 18px",fontSize:12.5,color:t.text3}}>Escala literal: esta materia no tiene promedio numérico.</div>
            ) : (<>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"12px 18px",borderTop:`1px solid ${t.border}`}}>
                <div>
                  <div style={{...lblS,fontSize:14}}>Promedio anual</div>
                  {its.some(x=>x.it.estado==="ep")&&<div style={{fontSize:11,color:"var(--danger-fg)",marginTop:2,fontWeight:600}}>Incluye un trimestre en E.P.</div>}
                </div>
                {anual!==null ? <span style={chipNota(anual)}>{fmtT(anual)}</span> : <span style={{color:t.text4}}>—</span>}
              </div>

              {its.map(({n,it})=>{
                const key = `${m.id}_${n}`;
                return (
                  <div key={n} style={{padding:"12px 18px",borderTop:`1px solid ${t.border}`}}>
                    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
                      <div style={{fontSize:14,color:t.text3,fontWeight:500}}>
                        {TRI_LBL[n-1]}
                        {it.estado==="curso"&&<span style={{fontSize:10.5,marginLeft:7,color:it.base<6?"var(--warn-fg)":t.text4,fontWeight:700}}>{it.base<6?"en riesgo":"en curso"}</span>}
                      </div>
                      <div style={{display:"flex",alignItems:"center",gap:8}}>
                        {it.estado==="vacio"&&<span style={{color:t.text4}}>—</span>}
                        {it.estado==="curso"&&<span style={chipS(t.hover,it.base<6?"var(--warn-fg)":t.text2,{border:`1.5px dashed ${t.border2}`})} title="Provisorio: el trimestre sigue abierto">{fmtT(it.base)}</span>}
                        {it.estado==="aprobado"&&<span style={chipNota(it.base)}>{fmtT(it.base)}</span>}
                        {it.estado==="ep"&&<>
                          <span style={{fontSize:11,color:t.text4}}>prom. {fmtT(it.base)}</span>
                          <span style={chipS("var(--danger-bg)","var(--danger-fg)")}>E.P.</span>
                        </>}
                        {it.estado==="recuperado"&&<>
                          <span style={chipS(t.hover,t.text3)}>E.P.</span>
                          <span style={{color:t.text4}}>→</span>
                          <span style={chipNota(it.final)}>{fmtT(it.final)}</span>
                        </>}
                      </div>
                    </div>

                    {it.estado==="ep"&&(
                      <button className="btn btn-primary" style={{marginTop:10,fontSize:12.5,padding:"7px 14px"}} onClick={()=>abrirModal(m.id,n)}>
                        <span className="seg-ic"><Icon name="plus" size={14}/></span>Registrar recuperatorio
                      </button>
                    )}
                    {it.recs.length>0&&(it.estado==="ep"||it.estado==="recuperado")&&(
                      <button style={{background:"none",border:"none",cursor:"pointer",padding:"8px 0 0",display:"block",color:"var(--accent)",fontSize:13,fontWeight:700}}
                        onClick={()=>setAbiertos(a=>({...a,[key]:!a[key]}))}>
                        {abiertos[key]?"▾":"▸"} Ver detalle de recuperatorio ({it.recs.length})
                      </button>
                    )}
                    {abiertos[key]&&it.recs.map(r=>(
                      <div key={r.id} style={{borderLeft:"4px solid var(--violet-fg)",background:t.hover,borderRadius:10,padding:"10px 12px 10px 14px",marginTop:8,fontSize:13,color:t.text2,lineHeight:1.6}}>
                        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
                          <div style={{minWidth:0}}>
                            <div><span style={lblS}>Fecha:</span> {r.fecha?fmtFull(r.fecha):"—"}</div>
                            <div><span style={lblS}>Nota:</span> <strong style={{color:Number(r.nota)>=6?"var(--ok-fg)":"var(--danger-fg)"}}>{r.nota}</strong> <span style={{fontSize:11,color:t.text4}}>{Number(r.nota)>=6?"· aprobado":"· sigue E.P."}</span></div>
                            <div style={{whiteSpace:"pre-wrap"}}><span style={lblS}>Temas evaluados:</span> {r.temas||"sin detalle"}</div>
                            {r.obs&&<div style={{whiteSpace:"pre-wrap"}}><span style={lblS}>Observaciones:</span> {r.obs}</div>}
                          </div>
                          <div style={{display:"flex",flexShrink:0}}>
                            <button className="icon-btn" aria-label="Editar recuperatorio" style={{width:30,height:30}} onClick={()=>abrirModal(m.id,n,r)}><Icon name="edit" size={14}/></button>
                            <button className="icon-btn" aria-label="Eliminar recuperatorio" style={{width:30,height:30,color:"var(--danger-fg)"}} onClick={()=>borrar(r)}><Icon name="trash" size={14}/></button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </>)}
          </div>
        ))}
      </div>

      {modal&&(
        <div className="modal-bg" onClick={cerrarModal}>
          <div className="modal" style={{maxWidth:420}} onClick={e=>e.stopPropagation()}
            onKeyDown={e=>{ if (e.key==="Enter" && (e.target.tagName==="INPUT" || e.ctrlKey || e.metaKey)) { e.preventDefault(); guardar(); } }}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4}}>
              <div style={{fontWeight:800,fontSize:16,color:t.text}}>{modal.id?"Editar":"Registrar"} recuperatorio</div>
              <button className="icon-btn" aria-label="Cerrar" onClick={cerrarModal}><Icon name="x" size={16}/></button>
            </div>
            <div style={{fontSize:12.5,color:t.text3,marginBottom:14}}>{matM?.nombre} · {TRI_LBL[modal.trimestre-1]}</div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
              <div>
                <div className="lbl">Fecha</div>
                <input type="date" className={`inp${intento&&!modal.fecha?" err":""}`} value={modal.fecha} onChange={e=>setModal(f=>({...f,fecha:e.target.value}))}/>
              </div>
              <div>
                <div className="lbl">Nota</div>
                <input className={`inp${intento&&(String(modal.nota).trim()===""||isNaN(Number(String(modal.nota).replace(",","."))))?" err":""}`} inputMode="decimal" autoFocus placeholder="Ej: 6"
                  value={modal.nota} onChange={e=>setModal(f=>({...f,nota:e.target.value}))}
                  style={{fontSize:20,fontWeight:700,textAlign:"center",fontFamily:"'DM Mono',monospace"}}/>
              </div>
              <div style={{gridColumn:"1/-1"}}>
                <div className="lbl">Temas evaluados</div>
                <textarea className="inp" rows={3} style={{resize:"vertical",fontFamily:"inherit"}} value={modal.temas} onChange={e=>setModal(f=>({...f,temas:e.target.value}))} placeholder="Qué entró en el recuperatorio"/>
              </div>
              <div style={{gridColumn:"1/-1"}}>
                <div className="lbl">Observaciones</div>
                <textarea className="inp" rows={2} style={{resize:"vertical",fontFamily:"inherit"}} value={modal.obs} onChange={e=>setModal(f=>({...f,obs:e.target.value}))} placeholder="Opcional"/>
              </div>
            </div>
            <div style={{display:"flex",gap:8,marginTop:14,alignItems:"center"}}>
              <button className="btn btn-primary" style={{flex:1}} onClick={guardar}>{modal.id?"Guardar cambios":"Guardar recuperatorio"}</button>
              <button className="btn btn-ghost" onClick={cerrarModal}>Cancelar</button>
            </div>
            <div className="only-desk" style={{fontSize:11,color:t.text4,marginTop:10,textAlign:"center"}}>Enter guarda · Esc cierra</div>
          </div>
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// CALIFICACIONES — con edición y fecha
// ════════════════════════════════════════════════════════════════════════════
// ── CARGA MASIVA ─────────────────────────────────────────────────────
// Grilla para cargar muchas notas seguidas (PC). Todas se guardan juntas en el trimestre elegido.
function CargaMasiva({materias, calificaciones, trimestres, tri, upd, onClose, tema:t}) {
  const LETRAS = ["S","MB","B","R","I"];
  const tr = trimestres?.[tri-1] || {};
  const clamp = (f) => { if (tr.inicio && f < tr.inicio) return tr.inicio; if (tr.fin && f > tr.fin) return tr.fin; return f; };
  const nueva = (p) => ({id:uid(), materiaId:p?.materiaId||"", tipo:p?.tipo||TIPOS_EVAL[0], fecha:p?.fecha||clamp(today()), nota:"", desc:""});
  const [rows, setRows] = useState(() => { const a = nueva(); return [a, nueva(a), nueva(a), nueva(a)]; });
  const [errs, setErrs] = useState({});
  const [foco, setFoco] = useState(null);
  const caja = useRef(null);

  useEffect(() => {
    if (!foco) return;
    caja.current?.querySelector(`[data-f="${foco.id}-${foco.c}"]`)?.focus();
    setFoco(null);
  }, [foco]);

  const mat = (id) => (materias||[]).find(m => m.id===id);
  const llenas = rows.filter(r => r.nota.trim()).length;
  const sucio = llenas > 0;

  const cambiar = (idx, campo, valor) => {
    setRows(rs => rs.map((r,i) => {
      if (i===idx) return {...r, [campo]:valor};
      // materia/tipo/fecha se arrastran a las filas de abajo que todavía no tienen nota
      if (i>idx && ["materiaId","tipo","fecha"].includes(campo) && !r.nota.trim()) return {...r, [campo]:valor};
      return r;
    }));
    setErrs(e => { const n={...e}; delete n[rows[idx].id]; return n; });
  };
  const agregar = () => {
    const nr = nueva(rows[rows.length-1]);
    setRows(rs => [...rs, nr]); setFoco({id:nr.id, c:"nota"});
  };
  const quitar = (idx) => setRows(rs => rs.length>1 ? rs.filter((_,i)=>i!==idx) : rs);

  const pegar = (e, idx) => {
    const txt = (e.clipboardData||window.clipboardData).getData("text");
    const vals = txt.split(/[\s;]+/).filter(Boolean);
    if (vals.length < 2) return;
    e.preventDefault();
    setRows(rs => {
      const out = [...rs];
      vals.forEach((v,k) => {
        const i = idx+k;
        if (!out[i]) out.push(nueva(out[out.length-1]));
        out[i] = {...out[i], nota:v};
      });
      return out;
    });
    avisar(`${vals.length} notas pegadas`, true);
  };

  const teclaNota = (e, idx) => {
    const r = rows[idx];
    if (e.key==="Enter" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); setFoco({id:r.id,c:"desc"}); }
    if (e.key==="ArrowDown" && rows[idx+1]) { e.preventDefault(); setFoco({id:rows[idx+1].id,c:"nota"}); }
    if (e.key==="ArrowUp" && rows[idx-1])   { e.preventDefault(); setFoco({id:rows[idx-1].id,c:"nota"}); }
  };
  const teclaDesc = (e, idx) => {
    const r = rows[idx];
    if (e.key==="Enter" && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (rows[idx+1]) setFoco({id:rows[idx+1].id,c:"nota"}); else agregar();
    }
    if (e.key==="ArrowDown" && rows[idx+1]) { e.preventDefault(); setFoco({id:rows[idx+1].id,c:"desc"}); }
    if (e.key==="ArrowUp" && rows[idx-1])   { e.preventDefault(); setFoco({id:rows[idx-1].id,c:"desc"}); }
  };

  const cerrar = () => {
    if (sucio && !window.confirm(`Tenés ${llenas} ${llenas===1?"nota cargada":"notas cargadas"} sin guardar. ¿Descartarlas?`)) return;
    onClose();
  };

  const guardar = () => {
    const filas = rows.map((r,i)=>({r,i})).filter(x => x.r.nota.trim());
    if (!filas.length) { avisar("Falta completar: al menos una nota"); return; }
    const nuevasErrs = {}; let primero = null; let msg = null;
    const out = [];
    filas.forEach(({r,i}) => {
      const m = mat(r.materiaId);
      const e = {};
      let valor = r.nota.trim();
      if (!m) { e.materia = true; msg = msg || `Fila ${i+1}: falta la materia`; }
      if (m?.escala === "literal") {
        valor = valor.toUpperCase();
        if (!LETRAS.includes(valor)) { e.nota = true; msg = msg || `Fila ${i+1}: la nota de ${m.nombre} va con letras (${LETRAS.join(", ")})`; }
      } else {
        const n = Number(valor.replace(",","."));
        if (isNaN(n) || n < 1 || n > 10) { e.nota = true; msg = msg || `Fila ${i+1}: la nota tiene que ir de 1 a 10`; }
        else valor = String(n);
      }
      if (!r.fecha) { e.fecha = true; msg = msg || `Fila ${i+1}: falta la fecha`; }
      if (Object.keys(e).length) { nuevasErrs[r.id] = e; if (!primero) primero = {id:r.id, c: e.materia?"materia":e.fecha?"fecha":"nota"}; }
      else out.push({id:uid(), materiaId:r.materiaId, valor, tipo:r.tipo, desc:r.desc.trim(), fecha:r.fecha, detalle:"", obs:"", agendaId:null, trimestre:tri});
    });
    if (msg) { setErrs(nuevasErrs); avisar(msg); if (primero) setFoco(primero); return; }
    upd("calificaciones", [...calificaciones, ...out]);
    avisar(`${out.length} ${out.length===1?"nota guardada":"notas guardadas"} en ${TRI_LBL[tri-1]}`, true);
    onClose();
  };

  const col = "minmax(120px,1.3fr) minmax(100px,1fr) 128px 68px minmax(120px,1.4fr) 28px";
  return (
    <div className="modal-bg" onClick={cerrar}>
      <div className="modal" ref={caja} style={{maxWidth:900}} onClick={e=>e.stopPropagation()}
        onKeyDown={e=>{ if (e.key==="Enter" && (e.ctrlKey||e.metaKey)) { e.preventDefault(); guardar(); } }}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4,gap:10}}>
          <div style={{fontWeight:800,fontSize:16,color:t.text}}>Carga masiva · {TRI_LBL[tri-1]}</div>
          <span className="chip" style={{marginLeft:"auto"}}>{llenas} {llenas===1?"nota lista":"notas listas"}</span>
          <button className="icon-btn" aria-label="Cerrar" onClick={cerrar}><Icon name="x" size={16}/></button>
        </div>
        <div style={{fontSize:12.5,color:t.text3,marginBottom:12}}>
          <b>Enter</b> pasa al campo siguiente, <b>↑ ↓</b> te mueve entre filas y podés pegar una columna de notas desde Excel en "Nota". Las filas vacías se ignoran.
        </div>
        <div style={{display:"grid",gridTemplateColumns:col,gap:8,fontSize:11,fontWeight:700,color:t.text3,textTransform:"uppercase",letterSpacing:.4,marginBottom:6}}>
          <span>Materia</span><span>Tipo</span><span>Fecha</span><span>Nota</span><span>Descripción</span><span/>
        </div>
        {rows.map((r,i)=>{
          const m = mat(r.materiaId), e = errs[r.id]||{};
          return (
            <div key={r.id} style={{display:"grid",gridTemplateColumns:col,gap:8,marginBottom:7,alignItems:"center"}}>
              <select className={`inp${e.materia?" err":""}`} data-f={`${r.id}-materia`} value={r.materiaId} onChange={ev=>cambiar(i,"materiaId",ev.target.value)}>
                <option value="">Elegí…</option>
                {(materias||[]).map(x=><option key={x.id} value={x.id}>{x.nombre}</option>)}
              </select>
              <select className="inp" value={r.tipo} onChange={ev=>cambiar(i,"tipo",ev.target.value)}>
                {TIPOS_EVAL.map(x=><option key={x} value={x}>{x}</option>)}
              </select>
              <input type="date" className={`inp${e.fecha?" err":""}`} data-f={`${r.id}-fecha`} value={r.fecha} min={tr.inicio||undefined} max={tr.fin||undefined} onChange={ev=>cambiar(i,"fecha",ev.target.value)}/>
              <input className={`inp${e.nota?" err":""}`} data-f={`${r.id}-nota`} inputMode="decimal" aria-label={`Nota fila ${i+1}`}
                placeholder={m?.escala==="literal"?"S/MB/B":"8,5"} value={r.nota}
                onChange={ev=>cambiar(i,"nota",ev.target.value)} onKeyDown={ev=>teclaNota(ev,i)} onPaste={ev=>pegar(ev,i)}/>
              <input className="inp" data-f={`${r.id}-desc`} aria-label={`Descripción fila ${i+1}`} placeholder="Opcional" value={r.desc}
                onChange={ev=>cambiar(i,"desc",ev.target.value)} onKeyDown={ev=>teclaDesc(ev,i)}/>
              <button className="icon-btn" aria-label="Quitar fila" title="Quitar fila" style={{width:28,height:28}} onClick={()=>quitar(i)}><Icon name="x" size={13}/></button>
            </div>
          );
        })}
        <div style={{display:"flex",alignItems:"center",gap:10,marginTop:12,flexWrap:"wrap"}}>
          <button className="btn btn-ghost" onClick={agregar}><span className="seg-ic"><Icon name="plus" size={15}/></span>Fila nueva</button>
          <div style={{marginLeft:"auto",display:"flex",gap:8,alignItems:"center"}}>
            <span style={{fontSize:12,color:t.text3}}>Ctrl + Enter guarda todas</span>
            <button className="btn btn-ghost" onClick={cerrar}>Cancelar</button>
            <button className="btn btn-primary" onClick={guardar}>Guardar {llenas>0?llenas:""} {llenas===1?"nota":"notas"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Calificaciones({materias,calificaciones:calsRaw,trimestres:triRaw,objetivos:objRaw,agenda:agendaRaw,upd,promedioMat,colMat,nomMat,go,tema:t}) {
  const calificaciones = calsRaw || [];
  const trimestres     = triRaw  || INIT.trimestres;
  const objetivos      = objRaw  || {};
  const agenda         = agendaRaw || [];

  const triInicial = (() => {
    const hoy = today();
    const trs = triRaw || INIT.trimestres;
    for (let i = 0; i < trs.length; i++) {
      if (trs[i].inicio && trs[i].fin && hoy >= trs[i].inicio && hoy <= trs[i].fin) return i + 1;
    }
    for (let i = 0; i < trs.length; i++) {
      if (trs[i].inicio && hoy < trs[i].inicio) return i + 1;
    }
    return 1;
  })();
  const [tri,     setTri]     = useState(triInicial);
  const [ms,      setMs]      = useState("all");
  const [orden,   setOrden]   = useState("fecha_desc");
  const [showAdd, setShowAdd] = useState(false);
  const [editId,  setEditId]  = useState(null);
  const [form,    setForm]    = useState({materiaId:"",valor:"",tipo:TIPOS_EVAL[0],desc:"",fecha:today(),detalle:"",obs:"",agendaId:null});
  const [showObj, setShowObj] = useState(false);
  const [masiva,  setMasiva]  = useState(false);
  const [objForm, setObjForm] = useState({});
  const [showCalc,setShowCalc]= useState(false);
  const [matDetalle,setMatDetalle]=useState(null);
  const [agendaModal,setAgendaModal]=useState(null); // ítem de agenda abierto
  // Estados de la calculadora — al nivel del componente
  const [notasCalc, setNotasCalc] = useState([""]);
  const [metaCalc,  setMetaCalc]  = useState("7");
  const [cantEval,  setCantEval]  = useState("1");

  const trI     = tri>0 ? trimestres[tri-1] : null;
  const cerrado = trI?.cerrado || false;
  const movil   = useMovil();
  const depsLista = [calificaciones, agenda, materias, trimestres, objetivos, tri, ms, orden, cerrado, t, upd, promedioMat, colMat, nomMat, movil];

  const esNum = v => v!=="PENDIENTE" && !isNaN(Number(v)) && v?.trim()!=="";

  const filtBase = calificaciones.filter(c=>
    (tri===0 || c.trimestre===tri) && (ms==="all"||c.materiaId===ms)
  );
  const filt = [...filtBase].sort((a,b)=>{
    if (orden==="fecha_desc") return (b.fecha||"").localeCompare(a.fecha||"");
    if (orden==="fecha_asc")  return (a.fecha||"").localeCompare(b.fecha||"");
    if (orden==="nota_desc")  return (esNum(b.valor)?Number(b.valor):-1)-(esNum(a.valor)?Number(a.valor):-1);
    if (orden==="nota_asc")   return (esNum(a.valor)?Number(a.valor):-1)-(esNum(b.valor)?Number(b.valor):-1);
    return 0;
  });

  // Clave de objetivo: "matId_tri"
  const objKey    = (matId) => `${matId}_${tri}`;
  const getObj    = (matId) => objetivos[objKey(matId)] ? Number(objetivos[objKey(matId)]) : null;

  const openAdd = () => {
    setEditId(null);
    setForm({materiaId:"",valor:"",tipo:TIPOS_EVAL[0],desc:"",fecha:today(),detalle:"",obs:"",agendaId:null});
    setShowAdd(true);
  };

  useEffect(() => {
    const h = (e) => {
      if (!teclaLibre(e)) return;
      const k = e.key.toLowerCase();
      if (k === "n") {
        e.preventDefault();
        if (tri === 0) avisar("Elegí un trimestre (1, 2 o 3) para cargar una nota");
        else if (cerrado) avisar("Este trimestre está cerrado");
        else openAdd();
      } else if (k==="l") {
        e.preventDefault();
        if (tri === 0) avisar("Elegí un trimestre (1, 2 o 3) para la carga masiva");
        else if (cerrado) avisar("Este trimestre está cerrado");
        else if (!movil) setMasiva(true);
      } else if (k==="0"||k==="1"||k==="2"||k==="3") setTri(Number(k));
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const openEdit = (c) => {
    setEditId(c.id);
    const agItem = c.agendaId ? (agenda||[]).find(a=>a.id===c.agendaId) : null;
    setForm({materiaId:c.materiaId,valor:c.valor,tipo:c.tipo||TIPOS_EVAL[0],desc:c.desc||"",fecha:c.fecha||today(),detalle:agItem?.detalle||c.detalle||"",obs:c.obs||"",agendaId:c.agendaId||null});
    setShowAdd(true);
  };

  const guardar = () => {
    { const f = faltaMsg([!form.materiaId&&"materia", !form.valor&&"nota"].filter(Boolean)); if (f) { avisar(f); return; } }
    // Calcular trimestre según las fechas configuradas en Configuración
    const calcTri = (fecha) => {
      if (!fecha) return tri > 0 ? tri : 1;
      for (let i=0; i<3; i++) {
        const tr = trimestres[i];
        if (tr.inicio && tr.fin && fecha >= tr.inicio && fecha <= tr.fin) return i+1;
      }
      // Fallback: si no cae en ningún trimestre configurado, usar meses fijos
      const m = new Date(fecha+"T00:00").getMonth()+1;
      return m<=4?1:m<=8?2:3;
    };
    const triPorFecha = calcTri(form.fecha);
    if (editId) {
      upd("calificaciones", calificaciones.map(c => c.id===editId ? {...c,...form,trimestre:triPorFecha} : c));
      // Si tiene agendaId, sincronizar el detalle con el ítem de agenda
      if (form.agendaId) {
        upd("agenda", (agenda||[]).map(a => a.id===form.agendaId ? {...a,detalle:form.detalle} : a));
      }
    } else {
      upd("calificaciones",[...calificaciones,{id:uid(),...form,trimestre:triPorFecha}]);
    }
    setShowAdd(false); setEditId(null);
  };

  const guardarObjetivos = () => {
    const nuevos = {...objetivos};
    Object.entries(objForm).forEach(([matId, val]) => {
      if (val) nuevos[`${matId}_${tri}`] = val;
      else delete nuevos[`${matId}_${tri}`];
    });
    upd("objetivos", nuevos);
    setShowObj(false);
  };

  const abrirObjetivos = () => {
    const init = {};
    (materias||[]).forEach(m => { init[m.id] = getObj(m.id) || ""; });
    setObjForm(init);
    setShowObj(true);
  };

  const cerrar=()=>{
    if (!window.confirm(`¿Cerrar ${TRI_LBL[tri-1]}?`)) return;
    const ps={}; (materias||[]).forEach(m=>{const v=promedioMat(m.id,tri);if(v)ps[m.id]=v.toFixed(2);});
    const nt=[...trimestres]; nt[tri-1]={...nt[tri-1],cerrado:true,promedios:ps}; upd("trimestres",nt);
    const nEP=(materias||[]).filter(m=>{const v=promedioMat(m.id,tri);return v!==null&&v<6;}).length;
    avisar(nEP?`Trimestre cerrado. ${nEP===1?"1 materia queda":nEP+" materias quedan"} en E.P. (mirá la pestaña Promedios).`:"Trimestre cerrado. ¡Ninguna materia en E.P.!", !nEP);
  };
  const abrir=()=>{
    if (!window.confirm("¿Reabrir el trimestre?")) return;
    const nt=[...trimestres]; nt[tri-1]={...nt[tri-1],cerrado:false}; upd("trimestres",nt);
  };

  const dist={}; for(let i=1;i<=10;i++) dist[i]=0;
  calificaciones.filter(c=>c.trimestre===tri&&c.valor!=="PENDIENTE").forEach(c=>{const v=Math.round(Number(c.valor));if(v>=1&&v<=10)dist[v]++;});
  const maxD=Math.max(1,...Object.values(dist));

  const esNumero = (v) => v !== "PENDIENTE" && !isNaN(Number(v)) && v.trim() !== "";

  const notaStyle = (valor) => {
    if (valor === "PENDIENTE") return {
      display:"inline-block",padding:"2px 9px",borderRadius:99,fontWeight:700,fontSize:12,
      fontFamily:"'DM Mono',monospace",background:"var(--warn-bg)",color:"var(--warn-fg)",
    };
    if (!esNumero(valor)) return {
      // Nota en letra (S, MB, B, R, I, etc.)
      display:"inline-block",padding:"2px 9px",borderRadius:99,fontWeight:700,fontSize:12,
      fontFamily:"'DM Mono',monospace",background:"var(--violet-bg)",color:"var(--violet-fg)",
    };
    const n = Number(valor);
    return {
      display:"inline-block",padding:"2px 9px",borderRadius:99,fontWeight:700,fontSize:12,
      fontFamily:"'DM Mono',monospace",
      background:n>=7?"var(--ok-bg)":n>=6?"var(--warn-bg)":"var(--danger-bg)",
      color:n>=7?"var(--ok-fg)":n>=6?"var(--warn-fg)":"var(--danger-fg)",
    };
  };


  return (
    <div>
      <div className="sec-title"><span className="sec-ic"><Icon name="chart" size={19}/></span>Calificaciones</div>
      <div className="sec-sub">Notas por trimestre · editables · con fecha y objetivos.</div>

      {/* Modal Calculadora */}
      {showCalc&&(()=>{
        const numeros = notasCalc.map(n=>Number(n)).filter(n=>n!==""&&!isNaN(n));
        const promActual = numeros.length ? (numeros.reduce((a,b)=>a+b,0)/numeros.length).toFixed(2) : null;
        const meta = Number(metaCalc);
        const cant = Math.max(1,parseInt(cantEval)||1);
        const notaNecesaria = numeros.length
          ? (((meta*(numeros.length+cant)) - numeros.reduce((a,b)=>a+b,0)) / cant).toFixed(2)
          : null;
        const notaNecNum = Number(notaNecesaria);
        return (
          <div className="modal-bg"
            onClick={()=>setShowCalc(false)}>
            <div className="modal" style={{maxWidth:400}}
              onClick={e=>e.stopPropagation()}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
                <div style={{fontWeight:700,fontSize:15,color:t.text}}>🧮 Calculadora de promedio</div>
                <button onClick={()=>setShowCalc(false)} style={{background:"none",border:"none",fontSize:18,color:t.text4,cursor:"pointer"}}>✕</button>
              </div>

              <div className="lbl" style={{marginBottom:6}}>Notas</div>
              {notasCalc.map((n,i)=>(
                <div key={i} style={{display:"flex",gap:8,marginBottom:6}}>
                  <input className="inp" type="text" placeholder={`Nota ${i+1}`} value={n}
                    style={{flex:1}}
                    onChange={e=>{const a=[...notasCalc];a[i]=e.target.value;setNotasCalc(a);}}/>
                  {notasCalc.length>1&&(
                    <button className="btn btn-danger" style={{padding:"4px 8px"}}
                      onClick={()=>setNotasCalc(notasCalc.filter((_,j)=>j!==i))}>✕</button>
                  )}
                </div>
              ))}
              <button className="btn btn-ghost" style={{width:"100%",marginBottom:14}}
                onClick={()=>setNotasCalc([...notasCalc,""])}>+ Agregar nota</button>

              {promActual&&(
                <div style={{background:Number(promActual)>=6?"var(--ok-bg)":"var(--danger-bg)",
                  border:`1.5px solid ${Number(promActual)>=6?"var(--ok-bd)":"var(--danger-bd)"}`,
                  borderRadius:12,padding:"12px 16px",marginBottom:14,
                  display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                  <div style={{fontSize:13,color:t.text2,fontWeight:600}}>Promedio actual</div>
                  <div style={{fontSize:28,fontWeight:800,fontFamily:"'DM Mono',monospace",
                    color:Number(promActual)>=7?"var(--ok-fg)":Number(promActual)>=6?"var(--warn-fg)":"var(--danger-fg)"}}>
                    {promActual}
                  </div>
                </div>
              )}

              <div style={{borderTop:`1.5px solid ${t.border}`,paddingTop:14}}>
                <div style={{fontWeight:600,fontSize:13,color:t.text,marginBottom:10}}>¿Qué nota necesito?</div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:10}}>
                  <div><div className="lbl">Meta de promedio</div>
                    <input className="inp" type="text" value={metaCalc} onChange={e=>setMetaCalc(e.target.value)} placeholder="Ej: 7"/>
                  </div>
                  <div><div className="lbl">Evaluaciones restantes</div>
                    <input className="inp" type="number" min="1" max="20" value={cantEval} onChange={e=>setCantEval(e.target.value)}/>
                  </div>
                </div>
                {notaNecesaria&&(
                  <div style={{background:notaNecNum>10||notaNecNum<1?"var(--danger-bg)":notaNecNum<=6?"var(--warn-bg)":"var(--ok-bg)",
                    border:`1.5px solid ${notaNecNum>10||notaNecNum<1?"var(--danger-bd)":notaNecNum<=6?"var(--warn-bd)":"var(--ok-bd)"}`,
                    borderRadius:12,padding:"12px 16px",textAlign:"center"}}>
                    {notaNecNum>10?(
                      <div style={{color:"var(--danger-fg)",fontWeight:600,fontSize:13}}>
                        ⚠️ No es posible llegar a {metaCalc} con {cant} evaluación/es restante/s.
                      </div>
                    ):notaNecNum<1?(
                      <div style={{color:"var(--ok-fg)",fontWeight:600,fontSize:13}}>
                        ✅ ¡Ya superaste el promedio de {metaCalc}! Aunque saques 1 en las restantes.
                      </div>
                    ):(
                      <>
                        <div style={{fontSize:11,color:t.text3,marginBottom:4}}>Necesitás sacar en promedio</div>
                        <div style={{fontSize:32,fontWeight:800,fontFamily:"'DM Mono',monospace",
                          color:notaNecNum>=7?"var(--ok-fg)":notaNecNum>=6?"var(--warn-fg)":"var(--danger-fg)"}}>
                          {notaNecesaria}
                        </div>
                        <div style={{fontSize:11,color:t.text4,marginTop:2}}>
                          en {cant===1?"la evaluación restante":`cada una de las ${cant} evaluaciones restantes`}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal detalle por materia */}
      {matDetalle&&(()=>{
        const m = (materias||[]).find(x=>x.id===matDetalle);
        if (!m) return null;
        const ultimas = [...calificaciones].filter(c=>c.materiaId===matDetalle)
          .sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")).slice(0,5);
        return (
          <div className="modal-bg"
            onClick={()=>setMatDetalle(null)}>
            <div className="modal" style={{maxWidth:400}}
              onClick={e=>e.stopPropagation()}>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:16}}>
                <div style={{width:12,height:40,borderRadius:6,background:m.color}}/>
                <div>
                  <div style={{fontWeight:800,fontSize:16,color:t.text}}>{m.nombre}</div>
                  <div style={{fontSize:11,color:t.text4}}>{m.escala==="literal"?"Escala literal":"Escala numérica"}</div>
                </div>
                <button onClick={()=>setMatDetalle(null)} style={{marginLeft:"auto",background:"none",border:"none",fontSize:18,color:t.text4,cursor:"pointer"}}>✕</button>
              </div>
              {/* Promedios */}
              <div style={{display:"flex",gap:8,marginBottom:14,flexWrap:"wrap"}}>
                {[1,2,3].map(t2=>{
                  const v=promedioMat(matDetalle,t2);
                  return v?(
                    <div key={t2} style={{background:m.color+"18",border:`1.5px solid ${m.color}44`,borderRadius:10,padding:"8px 14px",textAlign:"center",flex:1}}>
                      <div style={{fontSize:9,color:t.text4,marginBottom:2}}>{TRI_LBL[t2-1]}</div>
                      <div style={{fontSize:20,fontWeight:800,color:m.color,fontFamily:"'DM Mono',monospace"}}>{fmtP(v)}</div>
                    </div>
                  ):null;
                })}
                {promedioMat(matDetalle)&&(
                  <div style={{background:t.hover,border:`1.5px solid ${t.border}`,borderRadius:10,padding:"8px 14px",textAlign:"center",flex:1}}>
                    <div style={{fontSize:9,color:t.text4,marginBottom:2}}>Anual</div>
                    <div style={{fontSize:20,fontWeight:800,color:t.text,fontFamily:"'DM Mono',monospace"}}>{fmtP(promedioMat(matDetalle))}</div>
                  </div>
                )}
              </div>
              {/* Últimas notas */}
              <div style={{fontWeight:600,fontSize:12,color:t.text,marginBottom:8}}>Últimas calificaciones</div>
              {ultimas.length===0&&<div style={{fontSize:12,color:t.text4}}>Sin calificaciones registradas.</div>}
              {ultimas.map(c=>(
                <div key={c.id} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 0",borderBottom:`1px solid ${t.border}`}}>
                  <span style={notaStyle(c.valor)}>{c.valor}</span>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:12,color:t.text2,fontWeight:500}}>{c.desc||c.tipo||"—"}</div>
                    <div style={{fontSize:10,color:t.text4}}>{c.tipo} · {c.fecha?fmtFull(c.fecha):"Sin fecha"}</div>
                    {c.obs&&<div style={{fontSize:11,color:t.text3,marginTop:3,whiteSpace:"pre-wrap"}}>{c.obs}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      <div style={{display:"flex",gap:6,marginBottom:12,flexWrap:"wrap"}}>
        {[1,2,3].map(t2=>(
          <button key={t2} className={`btn ${tri===t2?"btn-primary":"btn-ghost"}`}
            style={{flex:1,minWidth:0,fontSize:11,padding:"7px 6px"}}
            onClick={()=>setTri(t2)}>{TRI_LBL[t2-1]}</button>
        ))}
        <button className={`btn ${tri===0?"btn-primary":"btn-ghost"}`}
          style={{padding:"7px 14px",fontSize:11}}
          onClick={()=>setTri(0)}>Todos</button>
      </div>

      {cerrado&&tri>0&&(
        <div style={{background:"var(--warn-bg)",border:"1.5px solid var(--warn-bd)",borderRadius:12,padding:"10px 14px",marginBottom:12,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
          <div style={{fontSize:12,fontWeight:700,color:"var(--warn-fg)"}}>
            🔒 TRIMESTRE CERRADO — PROMEDIO FINAL:&nbsp;
            {(materias||[]).map(m=>trI.promedios?.[m.id]&&<span key={m.id} style={{marginRight:8}}>{m.nombre.substring(0,7)}: <strong>{trI.promedios[m.id]}</strong></span>)}
          </div>
          <div style={{display:"flex",gap:6}}>{go&&<button className="btn btn-ghost" style={{fontSize:12}} onClick={()=>go("promedios")}>Ver Promedios</button>}<button className="btn btn-ghost" style={{fontSize:12}} onClick={abrir}>🔓 Reabrir</button></div>
        </div>
      )}

      <div className="gcals">
        <div>
          {/* Toolbar */}
          <div className="cal-bar" style={{display:"flex",gap:8,marginBottom:10,flexWrap:"wrap",alignItems:"center"}}>
            <select className="inp" style={{flex:1,minWidth:120}} value={ms} onChange={e=>setMs(e.target.value)}>
              <option value="all">Todas las materias</option>
              {(materias||[]).map(m=><option key={m.id} value={m.id}>{m.nombre}</option>)}
            </select>
            <select className="inp" style={{flex:1,minWidth:120}} value={orden} onChange={e=>setOrden(e.target.value)}>
              <option value="fecha_desc">Más reciente</option>
              <option value="fecha_asc">Más antigua</option>
              <option value="nota_desc">Mayor nota</option>
              <option value="nota_asc">Menor nota</option>
            </select>
            {!cerrado&&tri>0&&<button className="btn btn-primary" onClick={openAdd}>+ Nota</button>}
            {!cerrado&&tri>0&&!movil&&<button className="btn btn-ghost" onClick={()=>setMasiva(true)}><span className="seg-ic"><Icon name="list" size={15}/></span>Carga masiva</button>}
            {tri>0&&<button className="btn" style={{background:"var(--violet-bg)",color:"var(--violet-fg)",border:"1.5px solid var(--violet-bd)"}} onClick={abrirObjetivos}>🎯 Objetivos</button>}
            {!cerrado&&tri>0&&<button className="btn" style={{background:"var(--ok-bg)",color:"var(--ok-fg)",border:"1.5px solid var(--ok-bd)"}} onClick={cerrar}>Cerrar</button>}
            <button className="btn btn-ghost" onClick={()=>setShowCalc(true)}>Calculadora</button>
            <button className="btn btn-ghost" onClick={()=>{
              const prom = (materias||[]).map(m=>({m,v:promedioMat(m.id,tri)}));
              const rows = calificaciones.filter(c=>c.trimestre===tri).map(c=>`
                <tr><td>${nomMat(c.materiaId)}</td><td>${c.fecha?fmtFull(c.fecha):"—"}</td><td>${c.tipo||"—"}</td><td>${c.desc||"—"}</td>
                <td style="font-weight:700;color:${c.valor==="PENDIENTE"?"#C2410C":!isNaN(Number(c.valor))&&Number(c.valor)>=7?"#065F46":"#991B1B"}">${c.valor}</td><td style="font-size:12px;color:#475569;white-space:pre-wrap">${esc(c.obs)}</td></tr>
              `).join("");
              const w = window.open("","_blank");
              w.document.write(`<!DOCTYPE html><html><head><title>EduTrack — ${TRI_LBL[tri-1]}</title>
                <style>body{font-family:sans-serif;padding:32px;color:#0F172A}h1{font-size:20px;margin-bottom:4px}h2{font-size:14px;color:#64748B;font-weight:400;margin-bottom:24px}
                table{width:100%;border-collapse:collapse;margin-bottom:24px}th{text-align:left;font-size:11px;color:#94A3B8;text-transform:uppercase;padding:6px 10px;border-bottom:2px solid #F1F5F9}
                td{padding:8px 10px;font-size:13px;border-bottom:1px solid #F8FAFC}.promedios{display:flex;gap:16px;flex-wrap:wrap;margin-bottom:24px}
                .prom-card{border:1.5px solid #E2E8F0;border-radius:10px;padding:10px 16px;text-align:center}.prom-nombre{font-size:11px;color:#64748B}.prom-val{font-size:22px;font-weight:800;color:#0F172A}</style></head>
                <body><h1>📊 EduTrack — ${TRI_LBL[tri-1]}</h1><h2>${config?.alumno} · ${config?.nombre} · ${config?.anio}</h2>
                <div class="promedios">${prom.filter(x=>x.v!==null).map(x=>`<div class="prom-card"><div class="prom-nombre">${x.m.nombre}</div><div class="prom-val">${fmtP(x.v)}</div></div>`).join("")}</div>
                <table><thead><tr><th>Materia</th><th>Fecha</th><th>Tipo</th><th>Descripción</th><th>Nota</th><th>Observaciones</th></tr></thead><tbody>${rows}</tbody></table>
                <p style="font-size:11px;color:#94A3B8">Generado por EduTrack · ${new Date().toLocaleDateString("es-AR")}</p>
                <script>window.onload=function(){window.print();}<\/script>
                </body></html>`);
              w.document.close();
            }}>Imprimir / PDF</button>
          </div>

          {/* MODAL nueva/editar nota */}
          {masiva&&!cerrado&&tri>0&&<CargaMasiva materias={materias} calificaciones={calificaciones} trimestres={trimestres} tri={tri} upd={upd} onClose={()=>setMasiva(false)} tema={t}/>}
          {showAdd&&!cerrado&&(
            <div className="modal-bg"
              onClick={()=>{setShowAdd(false);setEditId(null);}}>
              <div className="modal" style={{maxWidth:420}}
                onClick={e=>e.stopPropagation()}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
                  <div style={{fontWeight:700,fontSize:15,color:t.text}}>{editId?"✏️ Editar":"➕ Nueva"} calificación</div>
                  <button onClick={()=>{setShowAdd(false);setEditId(null);}} style={{background:"none",border:"none",fontSize:18,color:t.text4,cursor:"pointer"}}>✕</button>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
                  <div style={{gridColumn:"1/-1"}}><div className="lbl">Materia</div>
                    <select className="inp" value={form.materiaId} onChange={e=>setForm(f=>({...f,materiaId:e.target.value}))}>
                      <option value="">Seleccioná...</option>
                      {(materias||[]).map(m=><option key={m.id} value={m.id}>{m.nombre}</option>)}
                    </select>
                  </div>
                  <div><div className="lbl">Fecha</div>
                    <input type="date" className="inp" value={form.fecha} onChange={e=>setForm(f=>({...f,fecha:e.target.value}))}/>
                  </div>
                  <div><div className="lbl">Tipo</div>
                    <select className="inp" value={form.tipo} onChange={e=>setForm(f=>({...f,tipo:e.target.value}))}>
                      {TIPOS_EVAL.map(t2=><option key={t2} value={t2}>{t2}</option>)}
                    </select>
                  </div>
                  <div style={{gridColumn:"1/-1"}}><div className="lbl">Descripción</div>
                    <input className="inp" value={form.desc} onChange={e=>setForm(f=>({...f,desc:e.target.value}))} placeholder="Ej: Unidad 3 — células, mitosis..."/>
                  </div>
                  <div style={{gridColumn:"1/-1"}}>
                    <div className="lbl">
                      Temas evaluados / Consigna
                      {form.agendaId&&<span style={{fontSize:10,color:"var(--accent)",fontWeight:500,marginLeft:6}}>· sincronizado con agenda</span>}
                      <span style={{fontSize:10,color:"#94A3B8",fontWeight:400,marginLeft:4}}>(soporta **negrita**, *itálica*, listas)</span>
                    </div>
                    <textarea className="inp" rows={3} style={{resize:"vertical",fontFamily:"inherit"}}
                      value={form.detalle||""}
                      onChange={e=>setForm(f=>({...f,detalle:e.target.value}))}
                      placeholder={"- Tema 1\n- Tema 2\n**Importante:** ..."}/>
                  </div>
                  <div style={{gridColumn:"1/-1"}}>
                    <div className="lbl">Nota</div>
                    {(()=>{
                      const mat = (materias||[]).find(m=>m.id===form.materiaId);
                      const esLiteral = mat?.escala === "literal";
                      const LETRAS = ["S","MB","B","R","I"];
                      if (esLiteral) return (
                        <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
                          {LETRAS.map(l=>(
                            <button key={l} type="button"
                              className={`btn ${form.valor===l?"btn-primary":"btn-ghost"}`}
                              style={{padding:"8px 16px",fontSize:14,fontFamily:"'DM Mono',monospace",fontWeight:700}}
                              onClick={()=>setForm(f=>({...f,valor:l}))}>
                              {l}
                            </button>
                          ))}
                          <label style={{display:"flex",alignItems:"center",gap:5,fontSize:12,color:t.text2,cursor:"pointer",marginLeft:4}}>
                            <input type="checkbox" checked={form.valor==="PENDIENTE"}
                              onChange={e=>setForm(f=>({...f,valor:e.target.checked?"PENDIENTE":""}))}
                              style={{width:14,height:14}}/>
                            Pendiente
                          </label>
                        </div>
                      );
                      return (
                        <div style={{display:"flex",gap:8,alignItems:"center"}}>
                          <input className="inp" type="text"
                            placeholder="Ej: 8.5"
                            value={form.valor==="PENDIENTE"?"":form.valor}
                            disabled={form.valor==="PENDIENTE"}
                            onChange={e=>setForm(f=>({...f,valor:e.target.value}))}
                            style={{flex:1,fontSize:22,fontWeight:700,textAlign:"center",opacity:form.valor==="PENDIENTE"?0.4:1}}
                          />
                          <label style={{display:"flex",alignItems:"center",gap:5,fontSize:12,color:t.text2,whiteSpace:"nowrap",cursor:"pointer"}}>
                            <input type="checkbox" checked={form.valor==="PENDIENTE"}
                              onChange={e=>setForm(f=>({...f,valor:e.target.checked?"PENDIENTE":""}))}
                              style={{width:14,height:14}}/>
                            Pendiente
                          </label>
                        </div>
                      );
                    })()}
                  </div>
                  <div style={{gridColumn:"1/-1"}}>
                    <div className="lbl">
                      Observaciones
                      <span style={{fontSize:10,color:"#94A3B8",fontWeight:400,marginLeft:6,textTransform:"none"}}>(lo que destacó o corrigió el profesor, motivo si desaprobaste…)</span>
                    </div>
                    <textarea className="inp" rows={3} style={{resize:"vertical",fontFamily:"inherit"}}
                      value={form.obs||""}
                      onChange={e=>setForm(f=>({...f,obs:e.target.value}))}
                      placeholder={"Ej: Destacó la prolijidad del desarrollo.\nCorregir ortografía y citar las fuentes."}/>
                  </div>
                </div>
                <div style={{display:"flex",gap:8,marginTop:14}}>
                  <button data-enter="1" className="btn btn-primary" style={{flex:1}} onClick={guardar}>{editId?"Guardar cambios":"Agregar nota"}</button>
                  <button className="btn btn-ghost" onClick={()=>{setShowAdd(false);setEditId(null);}}>Cancelar</button>
                </div>
              </div>
            </div>
          )}

          {/* Form objetivos */}
          {showObj&&(
            <div className="card" style={{marginBottom:10,border:`1.5px solid var(--violet-bd)`}}>
              <div style={{fontWeight:600,fontSize:13,marginBottom:4,color:t.text}}>🎯 Objetivos — {TRI_LBL[tri-1]}</div>
              <div style={{fontSize:11,color:t.text3,marginBottom:10}}>Definí la nota que querés alcanzar en cada materia este trimestre.</div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                {(materias||[]).map(m=>(
                  <div key={m.id} style={{display:"flex",alignItems:"center",gap:8}}>
                    <div style={{width:8,height:8,borderRadius:"50%",background:m.color,flexShrink:0}}/>
                    <span style={{fontSize:12,color:t.text2,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{m.nombre}</span>
                    <input type="number" min="1" max="10" step="0.1" className="inp"
                      style={{width:70,padding:"5px 8px",fontSize:12}}
                      placeholder="—"
                      value={objForm[m.id]||""}
                      onChange={e=>setObjForm(f=>({...f,[m.id]:e.target.value}))}
                    />
                  </div>
                ))}
              </div>
              <div style={{display:"flex",gap:8,marginTop:10}}>
                <button className="btn btn-primary" onClick={guardarObjetivos}>Guardar objetivos</button>
                <button className="btn btn-ghost" onClick={()=>setShowObj(false)}>Cancelar</button>
              </div>
            </div>
          )}

          {/* Resumen rápido (toca para ir a las métricas del final) */}
          <Congelar deps={depsLista} render={()=>(<>{(()=>{
            const num = filt.filter(c=>c.valor!=="PENDIENTE"&&!isNaN(Number(c.valor))&&c.valor?.trim()!=="");
            const apr = num.filter(c=>Number(c.valor)>=6).length;
            const des = num.length-apr;
            const pen = filt.filter(c=>c.valor==="PENDIENTE").length;
            const prm = num.length ? (num.reduce((a,c)=>a+Number(c.valor),0)/num.length).toFixed(2) : null;
            const chipS = (bg,fg)=>({background:bg,color:fg,borderRadius:99,padding:"4px 10px",fontSize:12,fontWeight:700,whiteSpace:"nowrap"});
            return (
              <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:10,flexWrap:"wrap"}}>
                <span style={chipS(t.hover,t.text)}>{filt.length} {filt.length===1?"nota":"notas"}</span>
                {apr>0&&<span style={chipS("var(--ok-bg)","var(--ok-fg)")}>{apr} aprob.</span>}
                {des>0&&<span style={chipS("var(--danger-bg)","var(--danger-fg)")}>{des} desaprob.</span>}
                {pen>0&&<span style={chipS("var(--warn-bg)","var(--warn-fg)")}>{pen} pend.</span>}
                {prm&&<span style={{...chipS(t.hover,t.text),fontFamily:"'DM Mono',monospace"}}>Prom. {prm}</span>}
                <button className="btn btn-ghost" style={{marginLeft:"auto",padding:"4px 10px",fontSize:12,minHeight:30,whiteSpace:"nowrap"}}
                  onClick={()=>document.getElementById("cal-panorama")?.scrollIntoView({behavior:"smooth",block:"start"})}>Ver panorama ↓</button>
              </div>
            );
          })()}</>)}/>

          {/* Lista móvil */}
          {movil&&<Congelar deps={depsLista} render={()=>(<div className="only-mob">
            {filt.length===0&&<div className="card" style={{textAlign:"center",color:t.text4,padding:"22px 0"}}>Sin calificaciones.</div>}
            <div className="nota-list">
              {filt.map(c=>{
                const agItem = c.agendaId ? (agenda||[]).find(a=>a.id===c.agendaId) : null;
                const detalle = agItem?.detalle || c.detalle;
                const nst = notaStyle(c.valor);
                return (
                  <div key={c.id} className="nota-item" style={{"--mc":colMat(c.materiaId)}}>
                    <div style={{flex:1,minWidth:0}}>
                      <button style={{background:"none",border:"none",cursor:"pointer",padding:0,textAlign:"left",maxWidth:"100%"}} onClick={()=>setMatDetalle(c.materiaId)}>
                        <span style={{color:t.text,fontSize:14,fontWeight:700}}>{nomMat(c.materiaId)}</span>
                      </button>
                      <div style={{fontSize:11,color:t.text3,marginTop:2}}>
                        {[c.tipo, c.fecha?fmtFull(c.fecha):null, tri===0?TRI_LBL[(c.trimestre||1)-1]:null].filter(Boolean).join(" · ")}
                      </div>
                      {c.desc&&<div style={{fontSize:12,color:t.text2,marginTop:3,fontStyle:"italic"}}>{c.desc}</div>}
                      {c.obs&&<div style={{fontSize:11,color:t.text2,marginTop:5,background:t.hover,borderLeft:"3px solid var(--warn-fg)",borderRadius:6,padding:"4px 8px",whiteSpace:"pre-wrap"}}>{c.obs}</div>}
                      {detalle&&(
                        <button style={{background:"none",border:"none",cursor:"pointer",padding:"4px 0 0",display:"flex",alignItems:"center",gap:4,color:"var(--accent)",fontSize:11,fontWeight:600}}
                          onClick={()=>setAgendaModal(agItem?agItem:{titulo:c.desc||"Temas evaluados",detalle:c.detalle,tipo:c.tipo,fecha:c.fecha,materiaId:c.materiaId})}>
                          <Icon name="info" size={12}/>Ver temas evaluados
                        </button>
                      )}
                    </div>
                    <div className="nota-big" style={{background:nst.background,color:nst.color}}>{c.valor==="PENDIENTE"?"…":c.valor}</div>
                    {!cerrado&&(
                      <div style={{display:"flex",flexDirection:"column",gap:2}}>
                        <button className="icon-btn" aria-label="Editar" style={{width:30,height:30}} onClick={()=>openEdit(c)}><Icon name="edit" size={14}/></button>
                        <button className="icon-btn" aria-label="Eliminar" style={{width:30,height:30,color:"var(--danger-fg)"}} onClick={()=>upd("calificaciones",calificaciones.filter(x=>x.id!==c.id))}><Icon name="trash" size={14}/></button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>)}/>}

          {/* Tabla (escritorio) */}
          {!movil&&<Congelar deps={depsLista} render={()=>(<div className="card only-desk">
            <div className="tscroll">
              <table>
                <thead><tr>
                  <th>Materia / Detalle</th>
                  <th className="hm">Fecha</th>
                  <th className="hm">Tipo</th>
                  {tri===0&&<th className="hm">Trim.</th>}
                  <th>Nota</th>
                  {!cerrado&&<th></th>}
                </tr></thead>
                <tbody>
                  {filt.length===0&&<tr><td colSpan={6} style={{textAlign:"center",color:t.text4,padding:"18px 0"}}>Sin calificaciones.</td></tr>}
                  {filt.map(c=>(
                    <tr key={c.id}>
                      <td>
                        <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:2}}>
                          <div style={{width:6,height:6,borderRadius:"50%",background:colMat(c.materiaId),flexShrink:0}}/>
                          <button style={{background:"none",border:"none",cursor:"pointer",padding:0,textAlign:"left"}}
                            onClick={()=>setMatDetalle(c.materiaId)}>
                            <span style={{color:t.text2,fontSize:12,fontWeight:600,textDecoration:"underline",textDecorationStyle:"dotted"}}>{nomMat(c.materiaId)}</span>
                          </button>
                        </div>
                        <div style={{fontSize:10,color:t.text4,display:"flex",gap:4,flexWrap:"wrap",alignItems:"center"}}>
                          {c.fecha&&<span style={{fontFamily:"'DM Mono',monospace"}}>{fmtFull(c.fecha)}</span>}
                          {c.tipo&&<span>· {c.tipo}</span>}
                        </div>
                        {c.desc&&<div style={{fontSize:11,color:t.text3,marginTop:2,fontStyle:"italic"}}>{c.desc}</div>}
                        {c.obs&&<div style={{fontSize:11,color:t.text2,marginTop:4,background:t.hover,borderLeft:"3px solid #F59E0B",borderRadius:6,padding:"4px 8px",whiteSpace:"pre-wrap"}}>{c.obs}</div>}
                        {(()=>{
                          const agItem = c.agendaId ? (agenda||[]).find(a=>a.id===c.agendaId) : null;
                          const detalle = agItem?.detalle || c.detalle;
                          if (!detalle) return null;
                          const modalData = agItem
                            ? agItem
                            : {titulo:c.desc||"Temas evaluados",detalle:c.detalle,tipo:c.tipo,fecha:c.fecha,materiaId:c.materiaId};
                          return (
                            <button style={{background:"none",border:"none",cursor:"pointer",padding:"2px 0",display:"flex",alignItems:"center",gap:3,marginTop:2}}
                              onClick={()=>setAgendaModal(modalData)}>
                              <span style={{fontSize:10,color:"var(--accent)",fontWeight:600}}>Ver temas evaluados</span>
                            </button>
                          );
                        })()}
                      </td>
                      <td className="hm" style={{color:t.text3,fontFamily:"'DM Mono',monospace",fontSize:11,whiteSpace:"nowrap"}}>{c.fecha?fmtFull(c.fecha):"—"}</td>
                      <td className="hm"><span className="chip" style={{background:t.hover,color:t.text2,fontSize:10}}>{c.tipo||"—"}</span></td>
                      {tri===0&&<td className="hm" style={{fontSize:10,color:t.text4}}>{TRI_LBL[(c.trimestre||1)-1]}</td>}
                      <td><span style={notaStyle(c.valor)}>{c.valor}</span></td>
                      {!cerrado&&(
                        <td>
                          <div style={{display:"flex",gap:4}}>
                            <button className="btn btn-ghost" style={{padding:"3px 6px",fontSize:11}} onClick={()=>openEdit(c)} aria-label="Editar"><Icon name="edit" size={13}/></button>
                            <button className="btn btn-danger" style={{padding:"3px 6px",fontSize:11}} onClick={()=>upd("calificaciones",calificaciones.filter(x=>x.id!==c.id))} aria-label="Eliminar"><Icon name="trash" size={13}/></button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>)}/>}

          {/* Objetivos */}
          {tri>0&&<Congelar deps={depsLista} render={()=>{
            const filasO = (materias||[]).filter(m=>m.escala!=="literal").map(m=>({m, v:promedioMat(m.id,tri), obj:getObj(m.id)})).filter(x=>x.v!=null||x.obj);
            const hayObj = filasO.some(x=>x.obj);
            return (
              <div className="card" style={{marginTop:10}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:12,flexWrap:"wrap"}}>
                  <div style={{fontWeight:700,fontSize:14,color:t.text}}>Promedios y objetivos · {TRI_LBL[tri-1]}</div>
                  <button className="btn btn-ghost" style={{padding:"4px 10px",fontSize:12,minHeight:30}} onClick={abrirObjetivos}>{hayObj?"Editar objetivos":"Definir objetivos"}</button>
                </div>
                {filasO.length===0&&<div style={{fontSize:13,color:t.text4}}>Cuando cargues notas, vas a ver acá el promedio de cada materia.</div>}
                <div style={{display:"flex",flexDirection:"column",gap:13}}>
                  {filasO.map(({m,v,obj})=>{
                    const falta = v!=null&&obj ? obj-v : null;
                    const ok = falta!=null && falta<=0;
                    const colB = v==null ? t.text4 : !obj ? (v>=7?"var(--ok-fg)":v>=6?"var(--warn-fg)":"var(--danger-fg)") : ok ? "var(--ok-fg)" : falta<=1 ? "var(--warn-fg)" : "var(--danger-fg)";
                    return (
                      <div key={m.id}>
                        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:5,gap:8}}>
                          <div style={{display:"flex",alignItems:"center",gap:7,minWidth:0}}>
                            <span style={{width:8,height:8,borderRadius:"50%",background:m.color,flexShrink:0}}/>
                            <span style={{fontSize:13,fontWeight:600,color:t.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{m.nombre}</span>
                          </div>
                          <div style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
                            {obj&&v!=null&&(ok
                              ? <span className="chip" style={{background:"var(--ok-bg)",color:"var(--ok-fg)"}}>Objetivo logrado</span>
                              : <span className="chip" style={{background:falta<=1?"var(--warn-bg)":"var(--danger-bg)",color:falta<=1?"var(--warn-fg)":"var(--danger-fg)"}}>Faltan {fmtP(falta)}</span>)}
                            {obj&&v==null&&<span style={{fontSize:12,color:t.text4}}>sin notas</span>}
                            <span style={{fontFamily:"'DM Mono',monospace",fontWeight:800,fontSize:14,color:v!=null?colB:t.text4,minWidth:34,textAlign:"right"}}>{v!=null?fmtP(v):"—"}</span>
                          </div>
                        </div>
                        <div style={{height:8,background:t.hover,borderRadius:99,position:"relative"}}>
                          <div style={{width:`${v!=null?Math.min(100,v*10):0}%`,height:"100%",borderRadius:99,background:colB,transition:"width .4s"}}/>
                          {obj&&<div title={`Objetivo: ${obj}`} style={{position:"absolute",top:-4,left:`${Math.min(100,obj*10)}%`,width:3,height:16,background:"var(--violet-fg)",borderRadius:2,transform:"translateX(-50%)"}}/>}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {hayObj&&<div style={{marginTop:10,fontSize:11.5,color:t.text4}}>La marca violeta es tu objetivo.</div>}
              </div>
            );
          }}/>}
        </div>

        {/* Panorama */}
        <Congelar deps={depsLista} render={()=>{
          const num = filt.filter(c=>esNum(c.valor));
          const apr = num.filter(c=>Number(c.valor)>=6).length;
          const des = num.length-apr;
          const pen = filt.filter(c=>c.valor==="PENDIENTE").length;
          const tot = apr+des+pen;
          const mats = ms==="all" ? (materias||[]).filter(m=>m.escala!=="literal") : (materias||[]).filter(m=>m.id===ms);
          const mediaDe = (n) => { const vs=mats.map(m=>n>0?promedioMat(m.id,n):promedioMat(m.id)).filter(v=>v!=null); return vs.length?vs.reduce((a,b)=>a+b,0)/vs.length:null; };
          const prom = mediaDe(tri);
          const prev = tri>1 ? mediaDe(tri-1) : null;
          const delta = prom!=null&&prev!=null ? prom-prev : null;
          const orden2 = [...num].sort((a,b)=>Number(b.valor)-Number(a.valor));
          const mejor = orden2[0], peor = orden2.length>1 ? orden2[orden2.length-1] : null;
          const d2 = Array(11).fill(0); num.forEach(c=>{const v=Math.round(Number(c.valor)); if(v>=1&&v<=10) d2[v]++;});
          const mx = Math.max(1,...d2);
          const colP = v => v>=7?"var(--ok-fg)":v>=6?"var(--warn-fg)":"var(--danger-fg)";
          const ctx = [ms!=="all"?nomMat(ms):null, tri>0?TRI_LBL[tri-1]:"Todo el año"].filter(Boolean).join(" · ");
          const fila = (rot,c) => c&&(
            <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"baseline",fontSize:12.5}}>
              <span style={{color:t.text3,minWidth:0}}>{rot}<span style={{color:t.text2,fontWeight:600}}> · {nomMat(c.materiaId)}</span></span>
              <span style={{fontFamily:"'DM Mono',monospace",fontWeight:800,color:colP(Number(c.valor))}}>{fmtP(Number(c.valor))}</span>
            </div>);
          return (
            <div id="cal-panorama" className="card" style={{height:"fit-content",scrollMarginTop:70}}>
              <div style={{fontWeight:700,fontSize:14,color:t.text}}>Panorama</div>
              <div style={{fontSize:11.5,color:t.text4,marginBottom:12}}>{ctx}</div>
              <div style={{display:"flex",alignItems:"baseline",gap:8,flexWrap:"wrap"}}>
                <span style={{fontFamily:"'DM Mono',monospace",fontWeight:800,fontSize:34,lineHeight:1,color:prom!=null?colP(prom):t.text4}}>{prom!=null?prom.toFixed(2):"—"}</span>
                {delta!=null&&Math.abs(delta)>=0.05&&<span style={{fontSize:12,fontWeight:700,color:delta>0?"var(--ok-fg)":"var(--danger-fg)"}}>{delta>0?"↑ +":"↓ −"}{Math.abs(delta).toFixed(2)}</span>}
              </div>
              <div style={{fontSize:11.5,color:t.text4,marginTop:3,marginBottom:14}}>{tri>0?"promedio del trimestre":"promedio anual"}{delta!=null?` · vs ${TRI_LBL[tri-2]}`:""}</div>
              {tot>0&&(<>
                <div style={{display:"flex",height:9,borderRadius:99,overflow:"hidden",background:t.hover}}>
                  {apr>0&&<div style={{width:`${apr/tot*100}%`,background:"var(--ok-fg)"}} title={`${apr} aprobadas`}/>}
                  {des>0&&<div style={{width:`${des/tot*100}%`,background:"var(--danger-fg)"}} title={`${des} desaprobadas`}/>}
                  {pen>0&&<div style={{width:`${pen/tot*100}%`,background:"var(--warn-fg)",opacity:.6}} title={`${pen} pendientes`}/>}
                </div>
                <div style={{display:"flex",gap:10,flexWrap:"wrap",fontSize:11.5,color:t.text3,marginTop:6,marginBottom:14}}>
                  <span><b style={{color:"var(--ok-fg)"}}>{apr}</b> aprobadas</span>
                  <span><b style={{color:"var(--danger-fg)"}}>{des}</b> desaprobadas</span>
                  {pen>0&&<span><b style={{color:"var(--warn-fg)"}}>{pen}</b> pendientes</span>}
                </div>
              </>)}
              {mejor&&<div style={{display:"flex",flexDirection:"column",gap:6,paddingTop:12,borderTop:`1px dashed ${t.border}`,marginBottom:14}}>
                {fila("Mejor nota",mejor)}{fila("Más baja",peor)}
              </div>}
              <div style={{fontSize:11,fontWeight:700,color:t.text4,textTransform:"uppercase",letterSpacing:".06em",marginBottom:7}}>Distribución</div>
              {[10,9,8,7,6,5,4,3,2,1].map(n=>(
                <div key={n} style={{display:"flex",alignItems:"center",gap:7,marginBottom:4}}>
                  <span style={{width:16,textAlign:"right",fontSize:11,fontWeight:700,color:t.text2,fontFamily:"'DM Mono',monospace"}}>{n}</span>
                  <div style={{flex:1,height:12,background:t.hover,borderRadius:4,overflow:"hidden"}}>
                    <div style={{height:"100%",width:`${d2[n]/mx*100}%`,borderRadius:4,background:n>=7?"var(--ok-fg)":n===6?"var(--warn-fg)":"var(--danger-fg)",transition:"width .4s"}}/>
                  </div>
                  <span style={{width:14,fontSize:11,color:t.text4}}>{d2[n]||""}</span>
                </div>
              ))}
            </div>
          );
        }}/>
      </div>


      {/* Modal detalle ítem de agenda */}
      {agendaModal&&(()=>{
        const a = agendaModal;
        const tc = a.tipo==="Evaluación"?{bg:"var(--danger-bg)",c:"var(--danger-fg)"}:a.tipo==="TP"?{bg:"var(--warn-bg)",c:"var(--warn-fg)"}:{bg:"var(--ok-bg)",c:"var(--ok-fg)"};
        return (
          <div className="modal-bg"
            onClick={()=>setAgendaModal(null)}>
            <div className="modal" style={{maxWidth:420}}
              onClick={e=>e.stopPropagation()}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
                <span style={{fontSize:13,fontWeight:700,padding:"3px 10px",borderRadius:99,background:tc.bg,color:tc.c}}>{a.tipo}</span>
                <button onClick={()=>setAgendaModal(null)} style={{background:"none",border:"none",fontSize:18,color:t.text4,cursor:"pointer"}}>✕</button>
              </div>
              <div style={{fontWeight:700,fontSize:16,color:t.text,marginBottom:6}}>{a.titulo}</div>
              <div style={{fontSize:12,color:t.text3,marginBottom:10,display:"flex",gap:12,flexWrap:"wrap"}}>
                {a.fecha&&<span>📅 {fmtFull(a.fecha)}</span>}
                <span style={{color:colMat(a.materiaId),fontWeight:600}}>● {nomMat(a.materiaId)}</span>
                {a.estado&&<span style={{color:a.estado==="Completado"?"var(--ok-fg)":"var(--warn-fg)",fontWeight:600}}>{a.estado==="Completado"?"✅":"⏳"} {a.estado}</span>}
              </div>
              {a.detalle&&(
                <div style={{background:t.hover,borderRadius:10,padding:"10px 12px",marginBottom:10}}>
                  <div style={{fontSize:11,color:t.text4,fontWeight:600,marginBottom:4,textTransform:"uppercase",letterSpacing:".04em"}}>Temas / Consigna</div>
                  <div style={{fontSize:13,color:t.text,lineHeight:1.5}}>{renderMd(a.detalle)}</div>
                </div>
              )}
              {a.tipoEval&&<div style={{fontSize:12,color:t.text3,marginBottom:6}}>📝 Tipo de evaluación: <strong>{a.tipoEval}</strong></div>}
              {a.prioridad&&<div style={{fontSize:12,color:t.text3}}>🎯 Prioridad: <strong>{a.prioridad}</strong></div>}
            </div>
          </div>
        );
      })()}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// AGENDA — con días correctos
// ════════════════════════════════════════════════════════════════════════════
function Agenda({materias,agenda:agendaRaw,calificaciones:calsRaw,diasEspeciales:diasRaw,trimestres,upd,colMat,nomMat,tema:t}) {
  const agenda         = agendaRaw || [];
  const calificaciones = calsRaw   || [];
  const diasEspeciales = diasRaw   || [];

  const [vista,   setVista]   = useState("lista");
  const [showAdd, setShowAdd] = useState(false);
  const [editId,  setEditId]  = useState(null);
  const [infoItem,   setInfoItem]   = useState(null);
  const [cargarNota, setCargarNota] = useState(null);
  const [notaVal,    setNotaVal]    = useState("");
  const [notaDesc,   setNotaDesc]   = useState("");
  const [notaObs,    setNotaObs]    = useState("");
  const [form,    setForm]    = useState({materiaId:"",fecha:today(),tipo:"Tarea",titulo:"",tipoEval:TIPOS_EVAL[0],estado:"Pendiente",detalle:"",links:[]});
  const [mes,     setMes]     = useState(()=>today().substring(0,7));
  const [intento, setIntento] = useState(false);
  const agendaRef = useRef(agenda);
  agendaRef.current = agenda;

  const getTri = f => {
    if (!f) return 1;
    for (let i=0;i<3;i++) {
      const tr=(trimestres||[])[i];
      if (tr?.inicio&&tr?.fin&&f>=tr.inicio&&f<=tr.fin) return i+1;
    }
    // Fallback meses fijos
    const m=new Date(f+"T00:00").getMonth()+1;
    return m<=4?1:m<=8?2:3;
  };

  // ── Google Calendar API ───────────────────────────────────────────────────
  const CLIENT_ID = "1067611331264-jfv5akl8l4cvq6r07hk98kont3r6sone.apps.googleusercontent.com";

  const getValidToken = () => new Promise((resolve) => {
    const token = localStorage.getItem("gcal_token");
    // Intentar usar el token existente primero
    if (token) { resolve(token); return; }
    // Si no hay token, pedir uno nuevo silenciosamente
    const cargarYPedir = () => {
      const client = window.google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: "https://www.googleapis.com/auth/calendar.events",
        prompt: "", // sin popup si ya está autorizado
        callback: (response) => {
          if (response.access_token) {
            localStorage.setItem("gcal_token", response.access_token);
            resolve(response.access_token);
          } else {
            resolve(null);
          }
        },
      });
      client.requestAccessToken();
    };
    if (window.google?.accounts?.oauth2) {
      cargarYPedir();
    } else {
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.onload = cargarYPedir;
      document.head.appendChild(s);
    }
  });

  const gcalCreate = async (item, matNombre) => {
    const token = await getValidToken();
    if (!token) return null;
    const emoji = item.tipo==="Evaluación"?"📝":item.tipo==="TP"?"📋":"✏️";
    const body = {
      summary: `${emoji} ${item.tipo}: ${item.titulo} — ${matNombre}`,
      description: item.detalle || "",
      start: { date: item.fecha },
      end:   { date: item.fecha },
      reminders: {
        useDefault: false,
        overrides: [
          { method:"popup", minutes: 3*24*60 },
          { method:"popup", minutes: 1*24*60 },
          { method:"popup", minutes: 0 },
        ],
      },
    };
    try {
      const res = await fetch("https://www.googleapis.com/calendar/v3/calendars/bbbe368ed691c23fb862f61a01160c3d7759f6632376cb041b3e6c0f2ddce788@group.calendar.google.com/events", {
        method: "POST",
        headers: { Authorization:`Bearer ${token}`, "Content-Type":"application/json" },
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        // Token expirado — limpiar y reintentar
        localStorage.removeItem("gcal_token");
        const newToken = await getValidToken();
        if (!newToken) return null;
        const res2 = await fetch("https://www.googleapis.com/calendar/v3/calendars/bbbe368ed691c23fb862f61a01160c3d7759f6632376cb041b3e6c0f2ddce788@group.calendar.google.com/events", {
          method: "POST",
          headers: { Authorization:`Bearer ${newToken}`, "Content-Type":"application/json" },
          body: JSON.stringify(body),
        });
        if (!res2.ok) return null;
        const data2 = await res2.json();
        return data2.id;
      }
      if (!res.ok) { console.log("GCal error:", await res.text()); return null; }
      const data = await res.json();
      return data.id;
    } catch(e) { console.error("GCal:", e); return null; }
  };

  const gcalDelete = async (gcalId) => {
    const token = await getValidToken();
    if (!token || !gcalId) return;
    try {
      await fetch(`https://www.googleapis.com/calendar/v3/calendars/bbbe368ed691c23fb862f61a01160c3d7759f6632376cb041b3e6c0f2ddce788@group.calendar.google.com/events/${gcalId}`, {
        method: "DELETE",
        headers: { Authorization:`Bearer ${token}` },
      });
    } catch(e) { console.error("GCal delete:", e); }
  };

  const gcalUpdate = async (gcalId, item, matNombre) => {
    const token = await getValidToken();
    if (!token || !gcalId) return;
    const emoji = item.tipo==="Evaluación"?"📝":item.tipo==="TP"?"📋":"✏️";
    const body = {
      summary: `${emoji} ${item.tipo}: ${item.titulo} — ${matNombre}`,
      description: item.detalle || "",
      start: { date: item.fecha },
      end:   { date: item.fecha },
    };
    try {
      await fetch(`https://www.googleapis.com/calendar/v3/calendars/bbbe368ed691c23fb862f61a01160c3d7759f6632376cb041b3e6c0f2ddce788@group.calendar.google.com/events/${gcalId}`, {
        method: "PATCH",
        headers: { Authorization:`Bearer ${token}`, "Content-Type":"application/json" },
        body: JSON.stringify(body),
      });
    } catch(e) { console.error("GCal update:", e); }
  };
  // ─────────────────────────────────────────────────────────────────────────

  const openAdd = () => {
    setEditId(null); setIntento(false);
    setForm({materiaId:"",fecha:today(),tipo:"Tarea",titulo:"",tipoEval:TIPOS_EVAL[0],estado:"Pendiente",detalle:"",links:[]});
    setShowAdd(true);
  };

  useEffect(() => {
    const h = (e) => {
      if (!teclaLibre(e)) return;
      const k = e.key.toLowerCase();
      if (k === "n") { e.preventDefault(); openAdd(); }
      else if (k === "v") setVista(v => v==="lista" ? "calendario" : "lista");
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const openEdit = (a) => {
    setEditId(a.id);
    setForm({materiaId:a.materiaId,fecha:a.fecha,tipo:a.tipo,titulo:a.titulo,tipoEval:a.tipoEval||TIPOS_EVAL[0],estado:a.estado,detalle:a.detalle||"",links:a.links||(a.link?[{nombre:"Link",url:a.link}]:[])});
    setShowAdd(true);
  };

  const saveItem = async () => {
    { const f = faltaMsg([!form.materiaId&&"materia", !form.titulo.trim()&&"título", !form.fecha&&"fecha"].filter(Boolean)); if (f) { setIntento(true); avisar(f); return; } }
    setIntento(false);
    const matNombre = nomMat(form.materiaId);

    if (editId) {
      const itemActual = agenda.find(a=>a.id===editId);
      // Actualizar en Google Calendar si tiene gcalId
      if (itemActual?.gcalId) gcalUpdate(itemActual.gcalId, form, matNombre);
      upd("agenda", agenda.map(a => a.id===editId ? {...a,...form} : a));
      const calVinculada = calificaciones.find(c=>c.agendaId===editId);
      if (calVinculada) {
        upd("calificaciones", calificaciones.map(c =>
          c.agendaId===editId
            ? {...c, materiaId:form.materiaId, fecha:form.fecha, desc:form.titulo, trimestre:getTri(form.fecha), tipo:form.tipo==="TP"?"TP":form.tipoEval||c.tipo}
            : c
        ));
      }
    } else {
      const id = uid();
      // Se guarda al instante; Google Calendar se sincroniza en segundo plano
      upd("agenda",[...agenda,{id,...form, gcalId: null}]);
      gcalCreate({...form, id}, matNombre).then(gcalId => {
        if (!gcalId) return;
        const cur = agendaRef.current;
        if (cur.some(a=>a.id===id)) upd("agenda", cur.map(a=>a.id===id ? {...a, gcalId} : a));
      }).catch(()=>{});
      if (form.tipo==="Evaluación"||form.tipo==="TP") {
        upd("calificaciones",[...calificaciones,{id:uid(),materiaId:form.materiaId,trimestre:getTri(form.fecha),valor:"PENDIENTE",tipo:form.tipo==="TP"?"TP":form.tipoEval,desc:form.titulo,fecha:form.fecha,agendaId:id}]);
      }
    }
    setForm({materiaId:"",fecha:today(),tipo:"Tarea",titulo:"",tipoEval:TIPOS_EVAL[0],estado:"Pendiente",detalle:"",links:[]});
    setEditId(null);
    setShowAdd(false);
  };

  const [showArchivados, setShowArchivados] = useState(false);

  // FIX: función que faltaba para actualizar estado de un item
  const updE = (id, estado) => upd("agenda", agenda.map(a => a.id===id ? {...a, estado} : a));

  // Lógica de archivado:
  // - Evaluaciones: se archivan automáticamente si la fecha ya pasó
  // - Tareas y TPs: se archivan si la fecha ya pasó Y el estado es Entregado o Evaluado
  const esArchivado = (a) => {
    const paso = a.fecha < today();
    if (a.tipo === "Evaluación") return paso;
    return paso && (a.estado === "Entregado" || a.estado === "Evaluado" || a.estado === "Completado");
  };

  const activos    = [...agenda].filter(a => !esArchivado(a)).sort((a,b)=>a.fecha.localeCompare(b.fecha));
  const archivados = [...agenda].filter(a =>  esArchivado(a)).sort((a,b)=>b.fecha.localeCompare(a.fecha));

  // FIX: al borrar agenda, también borrar la calificación PENDIENTE vinculada y el evento de GCal
  const del = id => {
    const item = agenda.find(a=>a.id===id);
    if (item?.gcalId) gcalDelete(item.gcalId);
    upd("agenda", agenda.filter(a=>a.id!==id));
    if (item && (item.tipo==="Evaluación"||item.tipo==="TP")) {
      upd("calificaciones", calificaciones.filter(c=>c.agendaId!==id));
    }
  };

  // Calendario
  const [anioM, mesM] = mes.split("-").map(Number);
  const mesDate  = new Date(anioM, mesM-1, 1);
  const diasMes  = new Date(anioM, mesM, 0).getDate();
  // FIX: primer día correcto para Argentina
  const primerDia = diaSemana(mes+"-01");
  const navMes = n => { const d=new Date(anioM, mesM-1+n, 1); setMes(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`); };
  const [diaSel, setDiaSel] = useState(()=>today());
  const hoyStr = today();
  const depsLista = [agenda, calificaciones, diasEspeciales, materias, vista, mes, diaSel, showArchivados, hoyStr, t, upd, colMat, nomMat];

  return (
    <div>
      <div className="sec-title"><span className="sec-ic"><Icon name="calendar" size={19}/></span>Agenda</div>
      <div className="sec-sub">Evaluaciones y tareas. Las evaluaciones se sincronizan con Calificaciones.</div>

      {/* Modal cargar nota desde agenda */}
      {cargarNota&&(()=>{
        const a = cargarNota;
        const mat = (materias||[]).find(m=>m.id===a.materiaId);
        const esLiteral = mat?.escala==="literal";
        const LETRAS = ["S","MB","B","R","I"];
        const guardarNota = () => {
          if (!notaVal) { avisar("Falta completar: la nota obtenida"); return; }
          const calcTri = (fecha) => {
            for (let i=0;i<3;i++) {
              const tr=(trimestres||[])[i];
              if (tr?.inicio&&tr?.fin&&fecha>=tr.inicio&&fecha<=tr.fin) return i+1;
            }
            const m=new Date(fecha+"T00:00").getMonth()+1;
            return m<=4?1:m<=8?2:3;
          };
          const calVinc = calificaciones.find(c=>c.agendaId===a.id&&c.valor==="PENDIENTE");
          if (calVinc) {
            upd("calificaciones", calificaciones.map(c=>
              c.id===calVinc.id ? {...c, valor:notaVal, desc:notaDesc, obs:notaObs, tipo:a.tipoEval||c.tipo} : c
            ));
          } else {
            upd("calificaciones",[...calificaciones,{
              id:uid(), materiaId:a.materiaId,
              trimestre:calcTri(a.fecha),
              valor:notaVal, tipo:a.tipoEval||"Evaluación",
              desc:notaDesc, obs:notaObs, fecha:a.fecha, agendaId:a.id
            }]);
          }
          upd("agenda", agenda.map(x=>x.id===a.id?{...x,estado:"Evaluado"}:x));
          setCargarNota(null);
          setNotaVal("");
          setNotaDesc("");
          setNotaObs("");
        };
        return (
          <div className="modal-bg"
            onClick={()=>setCargarNota(null)}>
            <div className="modal" style={{maxWidth:380}}
              onClick={e=>e.stopPropagation()}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
                <div style={{fontWeight:700,fontSize:15,color:t.text}}>Cargar nota</div>
                <button onClick={()=>setCargarNota(null)} style={{background:"none",border:"none",fontSize:18,color:t.text4,cursor:"pointer"}}>✕</button>
              </div>
              <div style={{background:t.hover,borderRadius:10,padding:"10px 14px",marginBottom:14}}>
                <div style={{fontWeight:600,fontSize:13,color:t.text}}>{a.titulo}</div>
                <div style={{fontSize:11,color:t.text3,marginTop:2}}>
                  {nomMat(a.materiaId)} · {fmtFull(a.fecha)}
                  {a.tipoEval&&<span> · {a.tipoEval}</span>}
                </div>
              </div>
              <div className="lbl" style={{marginBottom:6}}>Descripción / Temas evaluados</div>
              <input className="inp" value={notaDesc} onChange={e=>setNotaDesc(e.target.value)}
                placeholder="Ej: Unidad 3 — células..." style={{marginBottom:12}}/>
              <div className="lbl" style={{marginBottom:6}}>Nota obtenida</div>
              {esLiteral ? (
                <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:12}}>
                  {LETRAS.map(l=>(
                    <button key={l} className={`btn ${notaVal===l?"btn-primary":"btn-ghost"}`}
                      style={{flex:1,padding:"10px 4px",fontSize:15,fontWeight:700,fontFamily:"'DM Mono',monospace"}}
                      onClick={()=>setNotaVal(l)}>{l}</button>
                  ))}
                </div>
              ) : (
                <input className="inp" type="text" value={notaVal}
                  onChange={e=>setNotaVal(e.target.value)}
                  placeholder="Ej: 8.5"
                  style={{marginBottom:12,fontSize:28,fontWeight:800,textAlign:"center",fontFamily:"'DM Mono',monospace"}}/>
              )}
              <div className="lbl" style={{marginBottom:6}}>Observaciones <span style={{fontSize:10,color:"#94A3B8",fontWeight:400,textTransform:"none"}}>(opcional)</span></div>
              <textarea className="inp" rows={3} value={notaObs} onChange={e=>setNotaObs(e.target.value)}
                placeholder="Qué destacó o corrigió el profesor, motivo si desaprobaste…"
                style={{marginBottom:12,resize:"vertical",fontFamily:"inherit"}}/>
              <button data-enter="1" className="btn btn-primary" style={{width:"100%"}} onClick={guardarNota}>
                Guardar nota
              </button>
            </div>
          </div>
        );
      })()}

      {infoItem&&(()=>{
        const a = infoItem;
        const tc = a.tipo==="Evaluación"?{bg:"var(--danger-bg)",c:"var(--danger-fg)"}:a.tipo==="TP"?{bg:"var(--warn-bg)",c:"var(--warn-fg)"}:{bg:"var(--ok-bg)",c:"var(--ok-fg)"};
        return (
          <div className="modal-bg"
            onClick={()=>setInfoItem(null)}>
            <div className="modal" style={{maxWidth:420}}
              onClick={e=>e.stopPropagation()}>
              {/* Header */}
              <div style={{display:"flex",alignItems:"flex-start",gap:10,marginBottom:14}}>
                <div style={{width:4,minHeight:40,borderRadius:99,background:colMat(a.materiaId),flexShrink:0,marginTop:3}}/>
                <div style={{flex:1}}>
                  <div style={{fontWeight:700,fontSize:15,color:t.text,marginBottom:4}}>{a.titulo}</div>
                  <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                    <span className="badge" style={{background:tc.bg,color:tc.c}}>{a.tipo}</span>
                    <span style={{fontSize:11,color:t.text3,display:"flex",alignItems:"center",gap:3}}>
                      <div style={{width:6,height:6,borderRadius:"50%",background:colMat(a.materiaId)}}/>
                      {nomMat(a.materiaId)}
                    </span>
                    <span style={{fontSize:11,color:t.text3,fontFamily:"'DM Mono',monospace"}}>{fmtFull(a.fecha)}</span>
                  </div>
                </div>
                <button onClick={()=>setInfoItem(null)} style={{background:"none",border:"none",fontSize:18,color:t.text4,cursor:"pointer",padding:0}}>✕</button>
              </div>
              {/* Tipo de evaluación */}
              {a.tipoEval&&a.tipo==="Evaluación"&&(
                <div style={{marginBottom:10,padding:"6px 12px",background:t.hover,borderRadius:8}}>
                  <span style={{fontSize:11,color:t.text3,fontWeight:600}}>Tipo: </span>
                  <span style={{fontSize:11,color:t.text2}}>{a.tipoEval}</span>
                </div>
              )}
              {/* Estado */}
              <div style={{marginBottom:10,display:"flex",alignItems:"center",gap:8}}>
                <span style={{fontSize:11,color:t.text3,fontWeight:600}}>Estado:</span>
                <span style={{fontSize:11,background:a.estado==="Pendiente"?"var(--warn-bg)":a.estado==="Evaluado"?"var(--ok-bg)":"var(--info-bg)",
                  color:a.estado==="Pendiente"?"var(--warn-fg)":a.estado==="Evaluado"?"var(--ok-fg)":"var(--info-fg)",
                  padding:"2px 10px",borderRadius:99,fontWeight:600}}>{a.estado}</span>
              </div>
              {/* Detalle/Consigna */}
              {a.detalle&&(
                <div>
                  <div style={{fontSize:11,fontWeight:600,color:t.text3,marginBottom:6,textTransform:"uppercase",letterSpacing:".05em"}}>
                    {a.tipo==="Evaluación"?"Temas a evaluar":a.tipo==="TP"?"Consigna":"Detalle"}
                  </div>
                  <div style={{fontSize:13,color:t.text2,lineHeight:1.6,background:t.hover,borderRadius:10,padding:"10px 14px"}}>
                    {renderMd(a.detalle)}
                  </div>
                </div>
              )}
              {!a.detalle&&<div style={{fontSize:13,color:t.text4,fontStyle:"italic"}}>Sin detalle registrado.</div>}
              {/* Link */}
              {(()=>{
                const links=a.links&&a.links.length>0?a.links:a.link?[{nombre:"Link",url:a.link}]:[];
                if(links.length===0) return null;
                return (
                  <div style={{marginTop:12}}>
                    <div style={{fontSize:11,fontWeight:600,color:t.text3,marginBottom:6,textTransform:"uppercase",letterSpacing:".05em"}}>Links</div>
                    <div style={{display:"flex",flexDirection:"column",gap:6}}>
                      {links.map((l,i)=>(
                        <a key={i} href={l.url} target="_blank" rel="noopener noreferrer"
                          style={{display:"flex",alignItems:"center",gap:8,background:t.hover,borderRadius:8,padding:"8px 12px",textDecoration:"none"}}>
                          <span style={{display:"inline-flex",color:"var(--accent)"}}><Icon name="link" size={16}/></span>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{fontWeight:600,fontSize:12,color:"var(--accent)"}}>{l.nombre||"Link"}</div>
                            <div style={{fontSize:10,color:"#94A3B8",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{l.url}</div>
                          </div>
                          <span style={{fontSize:12,color:"#94A3B8",flexShrink:0}}>↗</span>
                        </a>
                      ))}
                    </div>
                  </div>
                );
              })()}
              {/* Acciones */}
              <div style={{display:"flex",gap:8,marginTop:16}}>
                <button className="btn btn-ghost" style={{flex:1}} onClick={()=>{setInfoItem(null);openEdit(a);}}><Icon name="edit" size={14}/> Editar</button>
                <button className="btn btn-danger" style={{flex:1}} onClick={()=>{setInfoItem(null);del(a.id);}}><Icon name="trash" size={14}/> Eliminar</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal cargar nota — manejado en Agenda */}

      <div style={{display:"flex",gap:8,marginBottom:16,flexWrap:"wrap",alignItems:"center"}}>
        <button className={`btn ${vista==="lista"?"btn-primary":"btn-ghost"}`} onClick={()=>setVista("lista")}><span className="seg-ic"><Icon name="list" size={15}/></span>Lista</button>
        <button className={`btn ${vista==="calendario"?"btn-primary":"btn-ghost"}`} onClick={()=>setVista("calendario")}><span className="seg-ic"><Icon name="calendar" size={15}/></span>Calendario</button>
        <button className="btn btn-primary" style={{marginLeft:"auto"}} onClick={openAdd}><span className="seg-ic"><Icon name="plus" size={15}/></span>Agregar</button>
      </div>

      {showAdd&&(
        <div className="modal-bg"
          onClick={()=>{setShowAdd(false);setEditId(null);}}>
          <div className="modal" style={{maxWidth:480}}
            onClick={e=>e.stopPropagation()}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
              <div style={{fontWeight:700,fontSize:15,color:t.text}}>{editId?"Editar":"Nueva"} tarea / evaluación</div>
              <button onClick={()=>{setShowAdd(false);setEditId(null);}} style={{background:"none",border:"none",fontSize:18,color:t.text4,cursor:"pointer"}}>✕</button>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
              <div><div className="lbl">Materia</div>
                <select className={"inp"+(intento&&!form.materiaId?" err":"")} value={form.materiaId} onChange={e=>setForm(f=>({...f,materiaId:e.target.value}))}>
                  <option value="">Seleccioná...</option>
                  {(materias||[]).map(m=><option key={m.id} value={m.id}>{m.nombre}</option>)}
                </select>
                {intento&&!form.materiaId&&<div className="fld-err">Elegí una materia</div>}
              </div>
              <div><div className="lbl">Fecha</div>
                <input type="date" className={"inp"+(intento&&!form.fecha?" err":"")} value={form.fecha} onChange={e=>setForm(f=>({...f,fecha:e.target.value}))}/>
                {intento&&!form.fecha&&<div className="fld-err">Falta la fecha</div>}
              </div>
              <div><div className="lbl">Tipo</div>
                <select className="inp" value={form.tipo} onChange={e=>setForm(f=>({...f,tipo:e.target.value}))}>
                  <option>Tarea</option><option>TP</option><option>Evaluación</option>
                </select>
              </div>
              {form.tipo==="Evaluación"&&(
                <div><div className="lbl">Tipo de evaluación</div>
                  <select className="inp" value={form.tipoEval} onChange={e=>setForm(f=>({...f,tipoEval:e.target.value}))}>
                    {TIPOS_EVAL.map(t2=><option key={t2} value={t2}>{t2}</option>)}
                  </select>
                </div>
              )}
              <div style={{gridColumn:"1/-1"}}><div className="lbl">Título</div>
                <input className={"inp"+(intento&&!form.titulo.trim()?" err":"")} value={form.titulo} onChange={e=>setForm(f=>({...f,titulo:e.target.value}))} placeholder="Ej: Parcial cap. 4-6"/>
                {intento&&!form.titulo.trim()&&<div className="fld-err">Falta el título</div>}
              </div>
              <div style={{gridColumn:"1/-1"}}>
                <div className="lbl">{form.tipo==="Evaluación"?"Temas a evaluar":form.tipo==="TP"?"Consigna":"Detalle / Descripción"}</div>
                <textarea className="inp" rows={3} value={form.detalle||""}
                  onChange={e=>setForm(f=>({...f,detalle:e.target.value}))}
                  placeholder={form.tipo==="Evaluación"?"Ej: Unidad 3 — células, mitosis y meiosis..."
                    :form.tipo==="TP"?"Ej: Investigar sobre la Revolución Industrial..."
                    :"Ej: Ejercicios 1 al 10 de la página 45..."}
                  style={{resize:"vertical"}}/>
              </div>
              <div style={{gridColumn:"1/-1"}}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:6}}>
                  <div className="lbl" style={{marginBottom:0}}>Links (opcional)</div>
                  <button type="button" className="btn btn-ghost" style={{fontSize:11,padding:"3px 10px"}}
                    onClick={()=>setForm(f=>({...f,links:[...(f.links||[]),{nombre:"",url:""}]}))}>
                    + Agregar link
                  </button>
                </div>
                {(form.links||[]).length===0&&(
                  <div style={{fontSize:12,color:"#94A3B8",fontStyle:"italic",padding:"4px 0"}}>Sin links agregados.</div>
                )}
                {(form.links||[]).map((l,i)=>(
                  <div key={i} style={{display:"flex",gap:6,marginBottom:6,alignItems:"center"}}>
                    <input className="inp" style={{width:110,flexShrink:0}} value={l.nombre}
                      onChange={e=>setForm(f=>({...f,links:f.links.map((x,j)=>j===i?{...x,nombre:e.target.value}:x)}))}
                      placeholder="Nombre"/>
                    <input className="inp" style={{flex:1}} type="url" value={l.url}
                      onChange={e=>setForm(f=>({...f,links:f.links.map((x,j)=>j===i?{...x,url:e.target.value}:x)}))}
                      placeholder="https://..."/>
                    <button type="button" className="btn btn-danger" style={{padding:"5px 9px",fontSize:12,flexShrink:0}}
                      onClick={()=>setForm(f=>({...f,links:f.links.filter((_,j)=>j!==i)}))}>✕</button>
                  </div>
                ))}
              </div>
            </div>
            {(form.tipo==="Evaluación"||form.tipo==="TP")&&!editId&&(
              <div className="info-box" style={{marginTop:10}}>Se creará automáticamente como <strong>PENDIENTE</strong> en Calificaciones.</div>
            )}
            <div style={{display:"flex",gap:8,marginTop:14}}>
              <button data-enter="1" className="btn btn-primary" style={{flex:1}} onClick={saveItem}>{editId?"Guardar cambios":"Agregar"}</button>
              <button className="btn btn-ghost" onClick={()=>{setShowAdd(false);setEditId(null);}}>Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {vista==="lista"&&<Congelar deps={depsLista} render={()=>(
        <div>
          {(()=>{
            const diff = a => Math.round((new Date(a.fecha+"T00:00") - new Date(today()+"T00:00")) / 864e5);
            const pend7 = activos.filter(a => a.tipo==="Evaluación" && diff(a)>=0 && diff(a)<=7).length;
            const atras = activos.filter(a => diff(a)<0).length;
            const grupos = [
              {k:"atr", label:"Atrasadas",     items:activos.filter(a=>diff(a)<0)},
              {k:"hoy", label:"Hoy",           items:activos.filter(a=>diff(a)===0)},
              {k:"man", label:"Mañana",        items:activos.filter(a=>diff(a)===1)},
              {k:"sem", label:"Esta semana",   items:activos.filter(a=>diff(a)>=2&&diff(a)<=7)},
              {k:"mas", label:"Más adelante",  items:activos.filter(a=>diff(a)>7)},
            ].filter(g=>g.items.length>0);
            const chipS = (bg,fg)=>({background:bg,color:fg,borderRadius:99,padding:"4px 11px",fontSize:12,fontWeight:700,whiteSpace:"nowrap"});
            return (
              <div>
                <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:6}}>
                  <span style={chipS(t.hover,t.text)}>{activos.length} {activos.length===1?"pendiente":"pendientes"}</span>
                  {pend7>0&&<span style={chipS("var(--danger-bg)","var(--danger-fg)")}>{pend7} {pend7===1?"evaluación":"evaluaciones"} esta semana</span>}
                  {atras>0&&<span style={chipS("var(--warn-bg)","var(--warn-fg)")}>{atras} {atras===1?"atrasada":"atrasadas"}</span>}
                </div>
                {activos.length===0&&(
                  <div className="card" style={{textAlign:"center",padding:"34px 16px",color:t.text3}}>
                    <div style={{display:"inline-grid",placeItems:"center",width:48,height:48,borderRadius:14,background:"var(--ok-bg)",color:"var(--ok-fg)",marginBottom:10}}><Icon name="check" size={24}/></div>
                    <div style={{fontWeight:700,color:t.text,fontSize:15}}>Todo al día</div>
                    <div style={{fontSize:12.5,marginTop:3}}>No tenés tareas ni evaluaciones pendientes.</div>
                  </div>
                )}
                {grupos.map(g=>(
                  <div key={g.k}>
                    <div className="ag-grp" style={g.k==="atr"?{color:"var(--danger-fg)"}:undefined}>{g.label}<i>{g.items.length}</i></div>
                    <div className="ag-list">
                      {g.items.map(a=>{
                        const d = diff(a);
                        const tc = a.tipo==="Evaluación"?{bg:"var(--danger-bg)",c:"var(--danger-fg)"}:a.tipo==="TP"?{bg:"var(--warn-bg)",c:"var(--warn-fg)"}:{bg:"var(--ok-bg)",c:"var(--ok-fg)"};
                        const dc = d<=1 ? {bg:"var(--danger-bg)",c:"var(--danger-fg)"} : d<=3 ? {bg:"var(--warn-bg)",c:"var(--warn-fg)"} : {bg:t.hover,c:t.text2};
                        const rel = d<0 ? `Hace ${-d} ${-d===1?"día":"días"}` : d===0 ? "Hoy" : d===1 ? "Mañana" : `En ${d} días`;
                        const hechoA = a.estado!=="Pendiente";
                        const nLinks = a.links?.length || (a.link?1:0);
                        const puedeNota = (a.tipo==="Evaluación"||a.tipo==="TP")&&a.estado!=="Evaluado"&&calificaciones.some(c=>c.agendaId===a.id);
                        return (
                          <div key={a.id} className="ag-card" style={{"--mc":colMat(a.materiaId)}}>
                            <div className="ag-top" onClick={()=>setInfoItem(a)}>
                              <div style={{flex:1,minWidth:0}}>
                                <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap"}}>
                                  <span className="badge" style={{background:tc.bg,color:tc.c}}>{a.tipo}{a.tipo==="Evaluación"&&a.tipoEval?` · ${a.tipoEval}`:""}</span>
                                  <span style={{fontSize:12,color:t.text3,fontWeight:600}}>{nomMat(a.materiaId)}</span>
                                  {nLinks>0&&<span style={{display:"inline-flex",alignItems:"center",gap:3,fontSize:11,color:"var(--accent)",fontWeight:600}}><Icon name="link" size={12}/>{nLinks}</span>}
                                </div>
                                <div className="ag-title">{a.titulo}</div>
                                {a.detalle&&<div className="ag-det">{String(a.detalle).replace(/[*_#`>]/g,"")}</div>}
                              </div>
                              <div className="ag-date" style={{background:dc.bg,color:dc.c}}>
                                <b>{rel}</b>
                                <span>{fmtFull(a.fecha)}</span>
                              </div>
                            </div>
                            <div className="ag-bot">
                              {a.tipo==="Evaluación"
                                ? <span className="ag-check on fija" title="Las evaluaciones son obligatorias: no se tildan"><span className="ag-box"><Icon name="check" size={13}/></span>Obligatoria</span>
                                : <button className={`ag-check${hechoA?" on":""}`} role="checkbox" aria-checked={hechoA}
                                    onClick={()=>updE(a.id,hechoA?"Pendiente":(a.tipo==="Tarea"?"Completado":"Entregado"))}>
                                    <span className="ag-box">{hechoA&&<Icon name="check" size={13}/>}</span>
                                    {a.tipo==="Tarea"?(hechoA?"Hecha":"Marcar como hecha"):(hechoA?"Entregado":"Marcar como entregado")}
                                  </button>}
                              <div className="ag-act">
                                {puedeNota&&(
                                  <button className="btn" style={{padding:"5px 11px",fontSize:12,background:"var(--ok-bg)",color:"var(--ok-fg)",border:"1.5px solid var(--ok-bd)",whiteSpace:"nowrap",marginRight:4}}
                                    onClick={()=>setCargarNota({agendaId:a.id,materiaId:a.materiaId,titulo:a.titulo,fecha:a.fecha,tipoEval:a.tipoEval})}>Cargar nota</button>
                                )}
                                <button className="icon-btn" aria-label="Ver detalle" title="Ver detalle" style={{width:32,height:32}} onClick={()=>setInfoItem(a)}><Icon name="info" size={15}/></button>
                                <button className="icon-btn" aria-label="Editar" title="Editar" style={{width:32,height:32}} onClick={()=>openEdit(a)}><Icon name="edit" size={15}/></button>
                                <button className="icon-btn" aria-label="Eliminar" title="Eliminar" style={{width:32,height:32,color:"var(--danger-fg)"}} onClick={()=>del(a.id)}><Icon name="trash" size={15}/></button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}

          {/* Archivados */}
          {archivados.length>0&&(
            <div className="card">
              <button style={{width:"100%",background:"none",border:"none",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"space-between",padding:0}}
                onClick={()=>setShowArchivados(s=>!s)}>
                <div style={{display:"flex",alignItems:"center",gap:8}}>
                  <span style={{display:"inline-flex",color:t.text3}}><Icon name="folder" size={15}/></span>
                  <span style={{fontWeight:600,fontSize:13,color:t.text3}}>Archivados</span>
                  <span style={{fontSize:11,background:t.hover,color:t.text4,padding:"2px 8px",borderRadius:99,fontWeight:600}}>{archivados.length}</span>
                </div>
                <span style={{fontSize:16,color:t.text4}}>{showArchivados?"▲":"▼"}</span>
              </button>

              {showArchivados&&(
                <div style={{marginTop:12}}>
                  <div className="tscroll">
                    <table>
                      <thead><tr>
                        <th>Fecha</th><th>Tipo</th>
                        <th>Título</th><th>Estado</th><th></th>
                      </tr></thead>
                      <tbody>
                        {archivados.map(a=>{
                          const tc=a.tipo==="Evaluación"?{bg:"var(--danger-bg)",c:"var(--danger-fg)"}:a.tipo==="TP"?{bg:"var(--warn-bg)",c:"var(--warn-fg)"}:{bg:"var(--ok-bg)",c:"var(--ok-fg)"};
                          return (
                            <tr key={a.id} style={{opacity:0.6}}>
                              <td style={{fontFamily:"'DM Mono',monospace",fontSize:11,whiteSpace:"nowrap",color:t.text3}}>{fmtFull(a.fecha)}</td>
                              <td><span className="badge" style={{background:tc.bg,color:tc.c}}>{a.tipo}</span></td>
                              <td>
                                <div style={{color:t.text3,fontSize:11,fontWeight:600}}>{nomMat(a.materiaId)}</div>
                                <div style={{color:t.text3,fontSize:12}}>{a.titulo}</div>
                              </td>
                              <td><span style={{fontSize:11,color:t.text4,background:t.hover,padding:"2px 8px",borderRadius:99}}>{a.estado}</span></td>
                              <td><button className="btn btn-danger" style={{padding:"3px 6px",fontSize:11}} onClick={()=>del(a.id)} aria-label="Eliminar"><Icon name="trash" size={13}/></button></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}/>}

      {vista==="calendario"&&<Congelar deps={depsLista} render={()=>(
        <div>
          <div className="card" style={{padding:"14px 12px"}}>
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12}}>
              <button className="icon-btn" aria-label="Mes anterior" onClick={()=>navMes(-1)}><Icon name="chevL" size={18}/></button>
              <span style={{flex:1,textAlign:"center",fontWeight:800,fontSize:15,color:t.text}}>
                {(m=>m.charAt(0).toUpperCase()+m.slice(1))(mesDate.toLocaleDateString("es-AR",{month:"long",year:"numeric"}))}
              </span>
              <button className="btn btn-ghost" style={{padding:"4px 10px",fontSize:12,minHeight:32}} onClick={()=>{setMes(today().substring(0,7));setDiaSel(today());}}>Hoy</button>
              <button className="icon-btn" aria-label="Mes siguiente" onClick={()=>navMes(1)}><Icon name="chevR" size={18}/></button>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(7,minmax(0,1fr))",gap:4}}>
              {["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map(d=>(
                <div key={d} style={{textAlign:"center",fontSize:10,fontWeight:700,color:t.text4,padding:"3px 0",textTransform:"uppercase",letterSpacing:".04em"}}>{d}</div>
              ))}
              {Array(primerDia).fill(null).map((_,i)=><div key={"e"+i}/>)}
              {Array(diasMes).fill(null).map((_,i)=>{
                const dia=i+1;
                const fs=`${mes}-${String(dia).padStart(2,"0")}`;
                const evs=agenda.filter(a=>a.fecha===fs);
                const esp=diasEspeciales.find(d=>d.fecha===fs);
                const isT=fs===today();
                const isSel=fs===diaSel;
                const esFinDeSemana = diaSemana(fs)>=5;
                return (
                  <button key={dia} onClick={()=>setDiaSel(fs)} aria-label={`Día ${dia}`} style={{
                    minHeight:54,borderRadius:10,cursor:"pointer",fontFamily:"inherit",textAlign:"left",
                    background:esp?"var(--warn-bg)":isSel?t.activeNav:esFinDeSemana?t.hover:t.card,
                    border:isSel?"2px solid var(--accent)":isT?"1.5px solid var(--accent)":`1px solid ${t.border}`,
                    padding:"4px 4px 3px",opacity:esFinDeSemana&&!isSel?0.7:1,display:"flex",flexDirection:"column",gap:3,minWidth:0,
                  }}>
                    <span style={{fontSize:12,fontWeight:isT||isSel?800:500,color:isT||isSel?"var(--accent)":t.text,lineHeight:1}}>{dia}</span>
                    <div style={{display:"flex",flexWrap:"wrap",gap:3}}>
                      {evs.slice(0,4).map(ev=>(
                        <span key={ev.id} style={{width:7,height:7,borderRadius:"50%",background:colMat(ev.materiaId),outline:ev.tipo==="Evaluación"?"2px solid var(--danger-fg)":"none",outlineOffset:0}}/>
                      ))}
                    </div>
                    {evs.length>4&&<span style={{fontSize:9,color:t.text4,lineHeight:1}}>+{evs.length-4}</span>}
                  </button>
                );
              })}
            </div>
            <div style={{display:"flex",gap:14,marginTop:12,fontSize:11,color:t.text3,flexWrap:"wrap"}}>
              <span style={{display:"inline-flex",alignItems:"center",gap:5}}><span style={{width:8,height:8,borderRadius:"50%",background:t.text4}}/>Tarea / TP</span>
              <span style={{display:"inline-flex",alignItems:"center",gap:5}}><span style={{width:8,height:8,borderRadius:"50%",background:t.text4,outline:"2px solid var(--danger-fg)"}}/>Evaluación</span>
              <span style={{display:"inline-flex",alignItems:"center",gap:5}}><span style={{width:10,height:10,borderRadius:3,background:"var(--warn-bg)",border:"1px solid var(--warn-bd)"}}/>Día especial</span>
            </div>
          </div>

          {(()=>{
            const evs = agenda.filter(a=>a.fecha===diaSel);
            const esp = diasEspeciales.find(d=>d.fecha===diaSel);
            const lbl = new Date(diaSel+"T00:00").toLocaleDateString("es-AR",{weekday:"long",day:"numeric",month:"long"});
            return (
              <div style={{marginTop:12}}>
                <div className="ag-grp">{lbl.charAt(0).toUpperCase()+lbl.slice(1)}<i>{evs.length}</i></div>
                {esp&&<div className="info-box" style={{marginBottom:8}}>{esp.desc||esp.tipo}</div>}
                {evs.length===0&&!esp&&<div className="card" style={{textAlign:"center",color:t.text4,padding:"18px 12px",fontSize:13}}>No hay nada agendado este día.</div>}
                <div className="ag-list">
                  {evs.map(a=>{
                    const tc = a.tipo==="Evaluación"?{bg:"var(--danger-bg)",c:"var(--danger-fg)"}:a.tipo==="TP"?{bg:"var(--warn-bg)",c:"var(--warn-fg)"}:{bg:"var(--ok-bg)",c:"var(--ok-fg)"};
                    return (
                      <div key={a.id} className="ag-card" style={{"--mc":colMat(a.materiaId),cursor:"pointer"}} onClick={()=>setInfoItem(a)}>
                        <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap"}}>
                          <span className="badge" style={{background:tc.bg,color:tc.c}}>{a.tipo}</span>
                          <span style={{fontSize:12,color:t.text3,fontWeight:600}}>{nomMat(a.materiaId)}</span>
                          <span style={{marginLeft:"auto",fontSize:11,color:t.text3}}>{a.estado}</span>
                        </div>
                        <div className="ag-title">{a.titulo}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      )}/>}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// ASISTENCIA
// ════════════════════════════════════════════════════════════════════════════
function Asistencia({materias,asistencia:asistenciaRaw,asistenciaMateria:asmRaw,upd,tema:t}) {
  const asistencia        = asistenciaRaw || [];
  const asistenciaMateria = asmRaw        || [];
  const [seccion, setSeccion] = useState("general"); // "general" | "materia"
  const [form,    setForm]    = useState({fecha:today(),tipo:"inasistencia_i",obs:"",valor:"1"});
  const [formMat, setFormMat] = useState({materiaId:"",fecha:today(),tipo:"inasistencia_i",obs:"",valor:"1"});
  const [limites, setLimites] = useState({});     // { matId: limite }
  const [showLim, setShowLim] = useState(false);

  // Calcular total con medias (cada media = 0.5)
  const calcTotal = (arr) => Math.round(arr.reduce((acc,a) => acc + valorFalta(a), 0)*100)/100;

  const total   = calcTotal(asistencia);
  const inasJ   = asistencia.filter(a=>a.tipo==="inasistencia_j"&&Number(a.valor??(a.media?0.5:1))===1).length;
  const inasJm  = asistencia.filter(a=>a.tipo==="inasistencia_j"&&Number(a.valor??(a.media?0.5:1))<1).length;
  const inasI   = asistencia.filter(a=>a.tipo==="inasistencia_i"&&Number(a.valor??(a.media?0.5:1))===1).length;
  const inasIm  = asistencia.filter(a=>a.tipo==="inasistencia_i"&&Number(a.valor??(a.media?0.5:1))<1).length;
  const tard    = asistencia.filter(a=>a.tipo==="tardanza").length;
  const pct     = Math.max(0,(180-total)/180*100).toFixed(1);
  const alerta  = total >= 20;

  const registrar = () => {
    upd("asistencia",[...asistencia,{id:uid(),...form}]);
    setForm(f=>({...f,obs:"",valor:"1"}));
  };

  const registrarMat = () => {
    if (!formMat.materiaId) { avisar("Falta completar: materia"); return; }
    upd("asistenciaMateria",[...asistenciaMateria,{id:uid(),...formMat}]);
    setFormMat(f=>({...f,obs:"",valor:"1"}));
  };

  const guardarLimites = () => {
    upd("config_asist_limites", limites);
    setShowLim(false);
  };

  // Por materia
  const totalPorMat = (matId) => calcTotal(asistenciaMateria.filter(a=>a.materiaId===matId));

  return (
    <div>
      <div className="sec-title"><span className="sec-ic"><Icon name="userCheck" size={19}/></span>Asistencia</div>
      <div className="sec-sub">Registro general con soporte de medias y registro por materia.</div>

      {/* Tabs */}
      <div style={{display:"flex",gap:8,marginBottom:14}}>
        <button className={`btn ${seccion==="general"?"btn-primary":"btn-ghost"}`} onClick={()=>setSeccion("general")}>General</button>
        <button className={`btn ${seccion==="materia"?"btn-primary":"btn-ghost"}`} onClick={()=>setSeccion("materia")}>Por materia</button>
      </div>

      {seccion==="general"&&(<>
        {/* Indicador circular */}
        {(()=>{
          const R=44, C=2*Math.PI*R, p=Math.max(0,Math.min(100,Number(pct)));
          const col = alerta?"var(--danger-fg)":p>=90?"var(--ok-fg)":"var(--warn-fg)";
          return (
            <div className="card" style={{display:"flex",alignItems:"center",gap:18,marginBottom:12}}>
              <div style={{position:"relative",width:104,height:104,flexShrink:0}}>
                <svg width="104" height="104" viewBox="0 0 104 104" style={{transform:"rotate(-90deg)"}}>
                  <circle cx="52" cy="52" r={R} fill="none" stroke={t.hover} strokeWidth="9"/>
                  <circle cx="52" cy="52" r={R} fill="none" stroke={col} strokeWidth="9" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C*(1-p/100)} style={{transition:"stroke-dashoffset .6s ease"}}/>
                </svg>
                <div style={{position:"absolute",inset:0,display:"grid",placeItems:"center",textAlign:"center"}}>
                  <div><div style={{fontFamily:"'DM Mono',monospace",fontWeight:800,fontSize:20,color:col,lineHeight:1}}>{pct}%</div><div style={{fontSize:9,color:t.text4,textTransform:"uppercase",letterSpacing:".05em",marginTop:3,fontWeight:600}}>asistencia</div></div>
                </div>
              </div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontWeight:700,fontSize:15,color:t.text}}>{total} {total===1?"inasistencia acumulada":"inasistencias acumuladas"}</div>
                <div style={{fontSize:12,color:t.text3,marginTop:4,lineHeight:1.5}}>Calculado sobre 180 días. {alerta?"Estás en zona de atención.":"Vas bien, seguí así."}</div>
              </div>
            </div>
          );
        })()}
        {/* KPIs */}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(130px,1fr))",gap:10,marginBottom:14}}>
          <KPI label="Just." value={inasJ} color="var(--accent)" sub={inasJm?`+ ${inasJm} medias`:""} tema={t}/>
          <KPI label="Injust." value={inasI} color="var(--danger-fg)" sub={inasIm?`+ ${inasIm} medias`:""} tema={t}/>
          <KPI label="Tardanzas" value={tard} color="var(--warn-fg)" tema={t}/>
          <KPI label="Total" value={total} color={alerta?"var(--danger-fg)":t.text} sub="equiv. enteras" tema={t}/>
        </div>

        {alerta&&<div style={{background:"var(--danger-bg)",border:"1.5px solid var(--danger-bd)",borderRadius:12,padding:"10px 14px",marginBottom:12,fontSize:13,color:"var(--danger-fg)",fontWeight:600,display:"flex",gap:8,alignItems:"center"}}>
          <Icon name="alert" size={16}/>¡Atención! Tenés {total} inasistencias. Te acercás al límite.
        </div>}

        <div className="gasist">
          <div className="card" style={{height:"fit-content"}}>
            <div style={{fontWeight:600,fontSize:13,marginBottom:10,color:t.text}}>Registrar</div>
            <div style={{marginBottom:8}}><div className="lbl">Fecha</div>
              <input type="date" className="inp" value={form.fecha} onChange={e=>setForm(f=>({...f,fecha:e.target.value}))}/>
            </div>
            <div style={{marginBottom:8}}><div className="lbl">Tipo</div>
              <select className="inp" value={form.tipo} onChange={e=>setForm(f=>({...f,tipo:e.target.value}))}>
                <option value="inasistencia_j">Inasistencia Justificada</option>
                <option value="inasistencia_i">Inasistencia Injustificada</option>
                <option value="tardanza">Tardanza</option>
              </select>
            </div>
            {form.tipo!=="tardanza"&&(
              <div style={{marginBottom:8}}>
                <div className="lbl">Cantidad</div>
                <div style={{display:"flex",gap:6,marginBottom:6,flexWrap:"wrap"}}>
                  {["0.2","0.5","1"].map(v=>(
                    <button key={v} type="button"
                      className={`btn ${form.valor===v?"btn-primary":"btn-ghost"}`}
                      style={{flex:1,fontSize:12,minWidth:44}}
                      onClick={()=>setForm(f=>({...f,valor:v}))}>
                      {v==="0.5"?"½":v==="1"?"Entera":v}
                    </button>
                  ))}
                </div>
                <input className="inp" type="number" min="0.1" max="1" step="0.1"
                  value={form.valor} onChange={e=>setForm(f=>({...f,valor:e.target.value}))}
                  placeholder="Ej: 0.2"/>
              </div>
            )}
            <div style={{marginBottom:12}}><div className="lbl">Observaciones</div>
              <input className="inp" value={form.obs} onChange={e=>setForm(f=>({...f,obs:e.target.value}))} placeholder="Opcional..."/>
            </div>
            <button data-enter="1" className="btn btn-primary" style={{width:"100%"}} onClick={registrar}>Registrar</button>
          </div>

          <div className="card">
            <div className="tscroll">
              <table>
                <thead><tr><th>Fecha</th><th>Tipo</th><th className="hm">Obs.</th><th/></tr></thead>
                <tbody>
                  {asistencia.length===0&&<tr><td colSpan={4} style={{textAlign:"center",color:t.text4,padding:18}}>Sin registros.</td></tr>}
                  {[...asistencia].sort((a,b)=>b.fecha.localeCompare(a.fecha)).map(a=>{
                    const cfg=a.tipo==="inasistencia_j"?{l:"Just.",bg:"var(--info-bg)",c:"var(--info-fg)"}
                      :a.tipo==="inasistencia_i"?{l:"Injust.",bg:"var(--danger-bg)",c:"var(--danger-fg)"}
                      :{l:"Tardanza",bg:"var(--warn-bg)",c:"var(--warn-fg)"};
                    return (
                      <tr key={a.id}>
                        <td style={{fontFamily:"'DM Mono',monospace",fontSize:11,whiteSpace:"nowrap",color:t.text2}}>{fmtFull(a.fecha)}</td>
                        <td>
                          <span className="badge" style={{background:cfg.bg,color:cfg.c}}>{cfg.l}</span>
                          {(()=>{const v=a.valor!==undefined?Number(a.valor):a.media?0.5:1; return v!==1?<span style={{marginLeft:4,fontSize:10,background:"var(--violet-bg)",color:"var(--violet-fg)",padding:"1px 6px",borderRadius:99,fontWeight:600,fontFamily:"'DM Mono',monospace"}}>{v}</span>:null;})()}
                        </td>
                        <td className="hm" style={{color:t.text3}}>{a.obs||"—"}</td>
                        <td><button className="btn btn-danger" style={{padding:"3px 6px",fontSize:11}} onClick={()=>upd("asistencia",asistencia.filter(x=>x.id!==a.id))}>🗑</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </>)}

      {seccion==="materia"&&(<>
        <div className="info-box" style={{marginBottom:14}}>
          ℹ️ Registrá faltas en materias con registro propio (Física, etc.) con su límite independiente del registro general.
        </div>

        {/* Resumen por materia */}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:10,marginBottom:14}}>
          {(materias||[]).filter(m=>asistenciaMateria.some(a=>a.materiaId===m.id)||(asmRaw||[]).length===0).map(m=>{
            const tot = totalPorMat(m.id);
            const lim = Number(asmRaw?.find?.(() => false) || 0); // placeholder
            const matLim = m.limiteAsist ? Number(m.limiteAsist) : null;
            const cerca = matLim && tot >= matLim * 0.7;
            const superado = matLim && tot >= matLim;
            return tot > 0 || matLim ? (
              <div key={m.id} className="card" style={{border:superado?"1.5px solid var(--danger-bd)":cerca?"1.5px solid var(--warn-bd)":`1.5px solid ${t.border}`}}>
                <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:6}}>
                  <div style={{width:8,height:8,borderRadius:"50%",background:m.color}}/>
                  <span style={{fontWeight:600,fontSize:13,color:t.text}}>{m.nombre}</span>
                </div>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end"}}>
                  <div>
                    <div style={{fontSize:26,fontWeight:800,fontFamily:"'DM Mono',monospace",color:superado?"var(--danger-fg)":cerca?"var(--warn-fg)":t.text,lineHeight:1}}>{tot}</div>
                    <div style={{fontSize:10,color:t.text4}}>faltas{matLim?` / ${matLim} máx`:""}</div>
                  </div>
                  {matLim&&(
                    <div style={{height:40,width:40,borderRadius:"50%",border:`3px solid ${superado?"#EF4444":cerca?"#F59E0B":"#10B981"}`,
                      display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:700,
                      color:superado?"var(--danger-fg)":cerca?"var(--warn-fg)":"var(--ok-fg)"}}>
                      {Math.round(tot/matLim*100)}%
                    </div>
                  )}
                </div>
                {superado&&<div style={{fontSize:11,color:"var(--danger-fg)",fontWeight:600,marginTop:4}}>¡Límite superado!</div>}
              </div>
            ) : null;
          }).filter(Boolean)}
        </div>

        {/* Configurar límites por materia */}
        <div className="card" style={{marginBottom:14}}>
          <div style={{fontWeight:700,fontSize:13,marginBottom:10,color:t.text}}><span style={{display:"inline-flex",verticalAlign:"-3px",marginRight:7,color:"var(--accent)"}}><Icon name="sliders" size={15}/></span>Límite de faltas por materia</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:10}}>
            {(materias||[]).map(m=>(
              <div key={m.id} style={{display:"flex",alignItems:"center",gap:8}}>
                <div style={{width:7,height:7,borderRadius:"50%",background:m.color,flexShrink:0}}/>
                <span style={{fontSize:12,color:t.text2,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{m.nombre}</span>
                <input type="number" min="1" max="50" className="inp" style={{width:60,padding:"5px 8px",fontSize:12}}
                  placeholder="—"
                  defaultValue={m.limiteAsist||""}
                  onBlur={e=>{
                    const val=e.target.value;
                    upd("materias",(materias||[]).map(x=>x.id===m.id?{...x,limiteAsist:val?Number(val):null}:x));
                  }}
                />
              </div>
            ))}
          </div>
          <div style={{fontSize:11,color:t.text4}}>El límite se guarda automáticamente al salir del campo.</div>
        </div>

        {/* Registrar falta por materia */}
        <div className="g2">
          <div className="card" style={{height:"fit-content"}}>
            <div style={{fontWeight:600,fontSize:13,marginBottom:10,color:t.text}}>Registrar falta por materia</div>
            <div style={{marginBottom:8}}><div className="lbl">Materia</div>
              <select className="inp" value={formMat.materiaId} onChange={e=>setFormMat(f=>({...f,materiaId:e.target.value}))}>
                <option value="">Seleccioná...</option>
                {(materias||[]).map(m=><option key={m.id} value={m.id}>{m.nombre}</option>)}
              </select>
            </div>
            <div style={{marginBottom:8}}><div className="lbl">Fecha</div>
              <input type="date" className="inp" value={formMat.fecha} onChange={e=>setFormMat(f=>({...f,fecha:e.target.value}))}/>
            </div>
            <div style={{marginBottom:8}}><div className="lbl">Tipo</div>
              <select className="inp" value={formMat.tipo} onChange={e=>setFormMat(f=>({...f,tipo:e.target.value}))}>
                <option value="inasistencia_j">Justificada</option>
                <option value="inasistencia_i">Injustificada</option>
              </select>
            </div>
            <div style={{marginBottom:8}}>
              <div className="lbl">Cantidad</div>
              <div style={{display:"flex",gap:6,marginBottom:6,flexWrap:"wrap"}}>
                {["0.2","0.5","1"].map(v=>(
                  <button key={v} type="button"
                    className={`btn ${formMat.valor===v?"btn-primary":"btn-ghost"}`}
                    style={{flex:1,fontSize:12,minWidth:44}}
                    onClick={()=>setFormMat(f=>({...f,valor:v}))}>
                    {v==="0.5"?"½":v==="1"?"Entera":v}
                  </button>
                ))}
              </div>
              <input className="inp" type="number" min="0.1" max="1" step="0.1"
                value={formMat.valor||"1"} onChange={e=>setFormMat(f=>({...f,valor:e.target.value}))}
                placeholder="Ej: 0.2"/>
            </div>
            <div style={{marginBottom:12}}><div className="lbl">Observaciones</div>
              <input className="inp" value={formMat.obs} onChange={e=>setFormMat(f=>({...f,obs:e.target.value}))} placeholder="Opcional..."/>
            </div>
            <button data-enter="1" className="btn btn-primary" style={{width:"100%"}} onClick={registrarMat}>Registrar</button>
          </div>

          <div className="card">
            <div style={{fontWeight:600,fontSize:13,marginBottom:10,color:t.text}}>Historial por materia</div>
            <div className="tscroll">
              <table>
                <thead><tr><th>Fecha</th><th>Materia</th><th>Tipo</th><th/></tr></thead>
                <tbody>
                  {asistenciaMateria.length===0&&<tr><td colSpan={4} style={{textAlign:"center",color:t.text4,padding:18}}>Sin registros.</td></tr>}
                  {[...asistenciaMateria].sort((a,b)=>b.fecha.localeCompare(a.fecha)).map(a=>{
                    const cfg=a.tipo==="inasistencia_j"?{l:"Just.",bg:"var(--info-bg)",c:"var(--info-fg)"}:{l:"Injust.",bg:"var(--danger-bg)",c:"var(--danger-fg)"};
                    const m=(materias||[]).find(x=>x.id===a.materiaId);
                    return (
                      <tr key={a.id}>
                        <td style={{fontFamily:"'DM Mono',monospace",fontSize:11,whiteSpace:"nowrap",color:t.text2}}>{fmtFull(a.fecha)}</td>
                        <td>
                          <div style={{display:"flex",alignItems:"center",gap:5}}>
                            <div style={{width:6,height:6,borderRadius:"50%",background:m?.color||"#94A3B8"}}/>
                            <span style={{fontSize:12,color:t.text2}}>{m?.nombre||"—"}</span>
                          </div>
                        </td>
                        <td><span className="badge" style={{background:cfg.bg,color:cfg.c}}>{cfg.l}</span></td>
                        <td><button className="btn btn-danger" style={{padding:"3px 6px",fontSize:11}} onClick={()=>upd("asistenciaMateria",asistenciaMateria.filter(x=>x.id!==a.id))}>🗑</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </>)}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// PROFESORES
// ════════════════════════════════════════════════════════════════════════════
function Profesores({materias,profesores:profesoresRaw,agenda,promedioMat,upd,colMat,nomMat,tema:t}) {
  const profesores = profesoresRaw || [];
  const VACIO = {materiaId:"",nombre:"",email:"",obs:"",estilo:""};
  const [modal,setModal] = useState(null);   // null | {id}
  const [form,setForm]   = useState(VACIO);
  const [intento,setIntento] = useState(false);

  const abrir = (p,matId) => {
    setIntento(false);
    if (p) { setForm({...VACIO,...p}); setModal({id:p.id}); }
    else   { setForm({...VACIO,materiaId:matId||""}); setModal({id:null}); }
  };
  const cerrar = () => setModal(null);
  const save = () => {
    setIntento(true);
    const f = faltaMsg([!form.materiaId&&"materia", !form.nombre.trim()&&"nombre del profesor"].filter(Boolean));
    if (f) { avisar(f); return; }
    const lim = {...form, nombre:form.nombre.trim(), email:(form.email||"").trim()};
    if (modal.id) upd("profesores", profesores.map(p=>p.id===modal.id?{...p,...lim}:p));
    else upd("profesores", [...profesores,{id:uid(),...lim}]);
    cerrar();
  };
  const borrar = (p) => { if (window.confirm(`¿Eliminar a ${p.nombre}?`)) upd("profesores", profesores.filter(x=>x.id!==p.id)); };

  const orden = (id) => { const i=(materias||[]).findIndex(m=>m.id===id); return i<0?999:i; };
  const lista = [...profesores].sort((a,b)=>orden(a.materiaId)-orden(b.materiaId) || (a.nombre||"").localeCompare(b.nombre||""));
  const sinProf = (materias||[]).filter(m=>!profesores.some(p=>p.materiaId===m.id));

  const iniciales = (n) => (n||"").replace(/^(profesor(a)?|profe|prof\.?|lic\.?|dr\.?|dra\.?)\s+/i,"").trim().split(/\s+/).slice(0,2).map(w=>(w[0]||"").toUpperCase()).join("") || "?";
  const hoy = today();
  const proxima = (matId) => (agenda||[])
    .filter(a=>a.materiaId===matId && a.tipo!=="Tarea" && a.fecha>=hoy && a.estado!=="Evaluado")
    .sort((a,b)=>a.fecha.localeCompare(b.fecha))[0];
  const cuando = (f) => { const d=Math.round((new Date(f+"T00:00")-new Date(hoy+"T00:00"))/864e5); return d===0?"hoy":d===1?"mañana":`en ${d} días`; };
  const colP = (v) => v>=7?"var(--ok-fg)":v>=6?"var(--warn-fg)":"var(--danger-fg)";

  return (
    <div>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4,flexWrap:"wrap",gap:8}}>
        <div className="sec-title"><span className="sec-ic"><Icon name="users" size={19}/></span>Profesores</div>
        <button className="btn btn-primary" onClick={()=>abrir(null)}><span className="seg-ic"><Icon name="plus" size={15}/></span>Agregar profesor</button>
      </div>
      <div className="sec-sub">Tus docentes, cómo evalúan y cómo te va con cada uno.</div>

      {lista.length===0&&(
        <div className="card" style={{textAlign:"center",padding:"34px 20px"}}>
          <div style={{fontWeight:700,fontSize:16,color:t.text,marginBottom:4}}>Cargá a tus profesores</div>
          <div style={{fontSize:13.5,color:t.text3,marginBottom:14}}>Guardá quién da cada materia, cómo evalúa y cómo contactarlo.</div>
          <button className="btn btn-primary" onClick={()=>abrir(null)}>Agregar profesor</button>
        </div>
      )}

      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(290px,1fr))",gap:14}}>
        {lista.map(p=>{
          const c = colMat(p.materiaId), prom = promedioMat(p.materiaId), prox = proxima(p.materiaId);
          const estilos = (p.estilo||"").split(/[,;·]+/).map(s=>s.trim()).filter(Boolean);
          return (
            <div key={p.id} className="card" style={{display:"flex",flexDirection:"column",gap:12}}>
              <div style={{display:"flex",alignItems:"center",gap:12}}>
                <div style={{width:44,height:44,borderRadius:14,background:`color-mix(in srgb, ${c} 16%, transparent)`,color:c,display:"grid",placeItems:"center",fontWeight:800,fontSize:15,flexShrink:0}}>{iniciales(p.nombre)}</div>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:15,color:t.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.nombre}</div>
                  <div style={{display:"flex",alignItems:"center",gap:6,fontSize:12.5,color:t.text3}}><span style={{width:8,height:8,borderRadius:"50%",background:c}}/>{nomMat(p.materiaId)}</div>
                </div>
                <button className="icon-btn" aria-label="Editar" title="Editar" style={{width:32,height:32}} onClick={()=>abrir(p)}><Icon name="edit" size={15}/></button>
                <button className="icon-btn" aria-label="Eliminar" title="Eliminar" style={{width:32,height:32,color:"var(--danger-fg)"}} onClick={()=>borrar(p)}><Icon name="trash" size={15}/></button>
              </div>
              {(prom!=null||prox)&&(
                <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                  {prom!=null&&<span className="chip" style={{background:t.hover,color:t.text2}}>Promedio <b style={{fontFamily:"'DM Mono',monospace",color:colP(prom),marginLeft:3}}>{fmtP(prom)}</b></span>}
                  {prox&&<span className="chip" style={{background:"var(--accent-bg, "+t.hover+")",color:"var(--accent)"}} title={prox.titulo}>{prox.tipo==="Evaluación"?"Evaluación":prox.tipo} {cuando(prox.fecha)}</span>}
                </div>
              )}
              {estilos.length>0&&(
                <div>
                  <div style={{fontSize:10.5,fontWeight:700,color:t.text4,textTransform:"uppercase",letterSpacing:".06em",marginBottom:5}}>Cómo evalúa</div>
                  <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{estilos.map(s=><span key={s} className="chip" style={{background:"var(--violet-bg)",color:"var(--violet-fg)"}}>{s}</span>)}</div>
                </div>
              )}
              {p.obs&&<div style={{fontSize:13,color:t.text2,background:t.hover,borderRadius:10,padding:"8px 11px",lineHeight:1.5,whiteSpace:"pre-wrap"}}>{p.obs}</div>}
              {p.email&&(
                <a href={`mailto:${p.email}`} style={{display:"inline-flex",alignItems:"center",gap:7,fontSize:13,color:"var(--accent)",textDecoration:"none",fontWeight:600,wordBreak:"break-all"}}>
                  <Icon name="message" size={14}/>{p.email}
                </a>
              )}
            </div>
          );
        })}
      </div>

      {sinProf.length>0&&lista.length>0&&(
        <div className="card" style={{marginTop:16}}>
          <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:4}}>Materias sin profesor cargado</div>
          <div style={{fontSize:12.5,color:t.text3,marginBottom:10}}>Tocá una para agregarlo.</div>
          <div style={{display:"flex",gap:7,flexWrap:"wrap"}}>
            {sinProf.map(m=>(
              <button key={m.id} className="est-chip" onClick={()=>abrir(null,m.id)}>
                <span style={{width:9,height:9,borderRadius:"50%",background:m.color}}/>{m.nombre}<Icon name="plus" size={12}/>
              </button>
            ))}
          </div>
        </div>
      )}

      {modal&&(
        <div className="modal-bg" onClick={cerrar}>
          <div className="modal" style={{maxWidth:460}} onClick={e=>e.stopPropagation()}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
              <div style={{fontWeight:800,fontSize:16,color:t.text}}>{modal.id?"Editar profesor":"Agregar profesor"}</div>
              <button className="icon-btn" aria-label="Cerrar" onClick={cerrar}><Icon name="x" size={16}/></button>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
              <div style={{gridColumn:"1/-1"}}><div className="lbl">Materia</div>
                <select className={`inp${intento&&!form.materiaId?" err":""}`} value={form.materiaId} onChange={e=>setForm(f=>({...f,materiaId:e.target.value}))}>
                  <option value="">Elegí una materia…</option>
                  {(materias||[]).map(m=><option key={m.id} value={m.id}>{m.nombre}</option>)}
                </select>
              </div>
              <div style={{gridColumn:"1/-1"}}><div className="lbl">Nombre</div>
                <input className={`inp${intento&&!form.nombre.trim()?" err":""}`} value={form.nombre} placeholder="Ej: Prof. García" autoFocus onChange={e=>setForm(f=>({...f,nombre:e.target.value}))}/>
              </div>
              <div style={{gridColumn:"1/-1"}}><div className="lbl">Email (opcional)</div>
                <input className="inp" type="email" value={form.email} placeholder="nombre@escuela.edu.ar" onChange={e=>setForm(f=>({...f,email:e.target.value}))}/>
              </div>
              <div style={{gridColumn:"1/-1"}}><div className="lbl">Cómo evalúa (separá con comas)</div>
                <input className="inp" value={form.estilo} placeholder="Oral, múltiple choice, trabajos prácticos" onChange={e=>setForm(f=>({...f,estilo:e.target.value}))}/>
              </div>
              <div style={{gridColumn:"1/-1"}}><div className="lbl">Observaciones</div>
                <textarea className="inp" rows={3} value={form.obs} style={{resize:"vertical",fontFamily:"inherit"}} placeholder="Qué le gusta, cómo corrige, cuándo responde…" onChange={e=>setForm(f=>({...f,obs:e.target.value}))}/>
              </div>
            </div>
            <div style={{display:"flex",gap:8,marginTop:14}}>
              <button data-enter="1" className="btn btn-primary" style={{flex:1}} onClick={save}>{modal.id?"Guardar cambios":"Agregar"}</button>
              <button className="btn btn-ghost" onClick={cerrar}>Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


// ════════════════════════════════════════════════════════════════════════════
// HORARIO
// ════════════════════════════════════════════════════════════════════════════
function Horario({materias,horario:horarioRaw,upd,colMat,nomMat,tema:t}) {
  const horario = horarioRaw || [];
  const vacio   = {dia:"Lunes",horaInicio:"07:15",horaFin:"07:55",materiaId:"",aula:""};
  const todayN  = DIAS[new Date().getDay()-1]||null;
  const [form,setForm]       = useState(vacio);
  const [editId,setEditId]   = useState(null);
  const [showAdd,setShowAdd] = useState(false);
  const [diaSel,setDiaSel]   = useState(todayN||"Lunes");
  const [ahora,setAhora]     = useState(()=>new Date());
  useEffect(()=>{ const i=setInterval(()=>setAhora(new Date()),60000); return ()=>clearInterval(i); },[]);
  const nowMin = ahora.getHours()*60+ahora.getMinutes();
  const toMin  = h => { const [a,b]=(h||"0:0").split(":").map(Number); return a*60+(b||0); };

  const guardar = () => {
    { const f = faltaMsg([!form.materiaId&&"materia", !form.horaInicio&&"hora de inicio", !form.horaFin&&"hora de fin"].filter(Boolean)); if (f) { avisar(f); return; } }
    if (toMin(form.horaFin) <= toMin(form.horaInicio)) { avisar("La hora de fin tiene que ser posterior a la de inicio"); return; }
    if (editId) upd("horario", horario.map(h=>h.id===editId?{...h,...form}:h));
    else        upd("horario", [...horario,{id:uid(),...form}]);
    setDiaSel(form.dia); setShowAdd(false); setEditId(null);
  };
  const abrirNuevo = () => { setEditId(null); setForm({...vacio,dia:diaSel}); setShowAdd(true); window.scrollTo({top:0,behavior:"smooth"}); };
  const abrirEdit  = b => { setEditId(b.id); setForm({dia:b.dia,horaInicio:b.horaInicio,horaFin:b.horaFin,materiaId:b.materiaId,aula:b.aula||""}); setShowAdd(true); window.scrollTo({top:0,behavior:"smooth"}); };
  const borrar     = b => upd("horario", horario.filter(h=>h.id!==b.id));
  const bloques    = dia => [...horario.filter(h=>h.dia===dia)].sort((a,b)=>(a.horaInicio||"").localeCompare(b.horaInicio||""));
  const enCurso    = (b,dia) => dia===todayN && toMin(b.horaInicio)<=nowMin && nowMin<toMin(b.horaFin);

  const acciones = (b,sz=30) => (
    <div style={{display:"flex",gap:2,flexShrink:0}}>
      <button className="icon-btn" aria-label="Editar bloque" title="Editar" style={{width:sz,height:sz}} onClick={()=>abrirEdit(b)}><Icon name="edit" size={14}/></button>
      <button className="icon-btn" aria-label="Eliminar bloque" title="Eliminar" style={{width:sz,height:sz,color:"var(--danger-fg)"}} onClick={()=>borrar(b)}><Icon name="trash" size={14}/></button>
    </div>
  );
  const bloqueFila = (b,dia) => (
    <div key={b.id} className="hoy-row" style={{"--mc":colMat(b.materiaId)}}>
      <div style={{textAlign:"center",minWidth:46,fontFamily:"'DM Mono',monospace",fontSize:11,color:t.text3,lineHeight:1.35}}>
        <b style={{display:"block",fontSize:14,color:t.text}}>{b.horaInicio}</b>{b.horaFin}
      </div>
      <div style={{flex:1,minWidth:0}}>
        <div style={{fontWeight:700,fontSize:14,color:t.text}}>{nomMat(b.materiaId)}</div>
        {b.aula&&<div style={{fontSize:12,color:t.text3,marginTop:1}}>Aula {b.aula}</div>}
      </div>
      {enCurso(b,dia)&&<span className="badge" style={{background:"var(--accent)",color:"#fff"}}>En curso</span>}
      {acciones(b)}
    </div>
  );
  const bloqueCompacto = (b,dia) => (
    <div key={b.id} className="hoy-row" style={{"--mc":colMat(b.materiaId),flexDirection:"column",alignItems:"stretch",gap:3,padding:"9px 8px 9px 14px"}}>
      <div style={{display:"flex",alignItems:"flex-start",gap:4}}>
        <div style={{flex:1,minWidth:0,fontWeight:700,fontSize:13,color:t.text,lineHeight:1.25}}>{nomMat(b.materiaId)}</div>
        {acciones(b,26)}
      </div>
      <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
        <span style={{fontFamily:"'DM Mono',monospace",fontSize:11.5,color:t.text3}}>{b.horaInicio} – {b.horaFin}</span>
        {b.aula&&<span style={{fontSize:11,color:t.text4}}>· Aula {b.aula}</span>}
        {enCurso(b,dia)&&<span className="badge" style={{background:"var(--accent)",color:"#fff"}}>En curso</span>}
      </div>
    </div>
  );

  return (
    <div>
      <div className="sec-title"><span className="sec-ic"><Icon name="clock" size={19}/></span>Horario semanal</div>
      <div className="sec-sub">Tus clases de la semana, con hora de inicio y fin personalizadas.</div>

      <div style={{display:"flex",gap:8,marginBottom:12,flexWrap:"wrap"}}>
        <button className="btn btn-primary" onClick={abrirNuevo}><span className="seg-ic"><Icon name="plus" size={15}/></span>Agregar bloque</button>
        <button className="btn btn-ghost hm" onClick={()=>window.print()}><span className="seg-ic"><Icon name="file" size={15}/></span>Imprimir</button>
      </div>

      {showAdd&&(
        <div className="card" style={{marginBottom:12}}>
          <div style={{fontWeight:700,fontSize:14,marginBottom:10,color:t.text}}>{editId?"Editar bloque":"Nuevo bloque"}</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
            <div><div className="lbl">Día</div>
              <select className="inp" value={form.dia} onChange={e=>setForm(f=>({...f,dia:e.target.value}))}>
                {DIAS.map(d=><option key={d}>{d}</option>)}
              </select>
            </div>
            <div><div className="lbl">Materia</div>
              <select className="inp" value={form.materiaId} onChange={e=>setForm(f=>({...f,materiaId:e.target.value}))}>
                <option value="">Seleccioná...</option>
                {(materias||[]).map(m=><option key={m.id} value={m.id}>{m.nombre}</option>)}
              </select>
            </div>
            <div><div className="lbl">Hora inicio</div>
              <input type="time" className="inp" value={form.horaInicio} onChange={e=>setForm(f=>({...f,horaInicio:e.target.value}))}/>
            </div>
            <div><div className="lbl">Hora fin</div>
              <input type="time" className="inp" value={form.horaFin} onChange={e=>setForm(f=>({...f,horaFin:e.target.value}))}/>
            </div>
            <div style={{gridColumn:"1 / -1"}}><div className="lbl">Aula (opcional)</div>
              <input className="inp" value={form.aula} onChange={e=>setForm(f=>({...f,aula:e.target.value}))} placeholder="Ej: A1"/>
            </div>
          </div>
          <div style={{display:"flex",gap:8,marginTop:12}}>
            <button data-enter="1" className="btn btn-primary" onClick={guardar}>{editId?"Guardar cambios":"Agregar"}</button>
            <button className="btn btn-ghost" onClick={()=>{setShowAdd(false);setEditId(null);}}>Cancelar</button>
          </div>
        </div>
      )}

      {/* Celular: pestañas por día */}
      <div className="only-mob">
        <div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:6,marginBottom:12}}>
          {DIAS.map(d=>{
            const sel=d===diaSel, n=bloques(d).length;
            return (
              <button key={d} onClick={()=>setDiaSel(d)} aria-label={d} style={{
                border:sel?"2px solid var(--accent)":`1px solid ${t.border}`,background:sel?t.activeNav:t.card,
                borderRadius:12,padding:"8px 0 7px",cursor:"pointer",fontFamily:"inherit",
                color:sel?"var(--accent)":t.text2,fontWeight:sel?800:600,fontSize:13,position:"relative"}}>
                {d.substring(0,3)}
                <div style={{fontSize:10,fontWeight:600,color:sel?"var(--accent)":t.text4,marginTop:1}}>{d===todayN?"hoy":`${n} cl.`}</div>
              </button>
            );
          })}
        </div>
        {bloques(diaSel).length===0
          ? <div className="card" style={{textAlign:"center",padding:"22px 14px",color:t.text3,fontSize:13}}>Sin clases el {diaSel.toLowerCase()}.</div>
          : <div className="ag-list">{bloques(diaSel).map(b=>bloqueFila(b,diaSel))}</div>}
      </div>

      {/* PC: semana completa */}
      <div className="only-desk" style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:12,alignItems:"start"}}>
        {DIAS.map(dia=>{
          const esHoy=dia===todayN, bl=bloques(dia);
          return (
            <div key={dia}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"2px 4px 8px",
                fontWeight:800,fontSize:12,letterSpacing:".05em",textTransform:"uppercase",color:esHoy?"var(--accent)":t.text3}}>
                {dia}{esHoy&&<span className="badge" style={{background:"var(--accent)",color:"#fff"}}>Hoy</span>}
              </div>
              <div className="ag-list" style={{gap:8}}>
                {bl.length===0&&<div style={{fontSize:12,color:t.text4,textAlign:"center",padding:"16px 0",border:`1px dashed ${t.border}`,borderRadius:12}}>Sin clases</div>}
                {bl.map(b=>bloqueCompacto(b,dia))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// ESTADÍSTICAS
// ════════════════════════════════════════════════════════════════════════════
function Estadisticas({materias,promedioMat,infoTri,calificaciones,config,tema:t}) {
  const [ocultas,setOcultas] = useState({});
  const mats = (materias||[]).filter(m=>m.escala!=="literal");
  const nLit = (materias||[]).length - mats.length;
  const esN = c => c.valor!=="PENDIENTE" && String(c.valor).trim()!=="" && !isNaN(Number(c.valor));
  const col = v => v==null ? t.text4 : v>=7 ? "var(--ok-fg)" : v>=6 ? "var(--warn-fg)" : "var(--danger-fg)";
  const media = vs => { const a = vs.filter(v=>v!=null); return a.length ? a.reduce((x,y)=>x+y,0)/a.length : null; };

  const filas = mats.map(m=>{
    const tr = [1,2,3].map(n=>infoTri(m.id,n));
    const fin = tr.map(x=>x.final);
    const con = fin.map((v,i)=>v==null?null:v).filter(v=>v!=null);
    const delta = con.length>=2 ? con[con.length-1]-con[con.length-2] : null;
    return {m, tr, fin, anual:promedioMat(m.id), delta};
  }).sort((a,b)=>(b.anual??-1)-(a.anual??-1));
  const conDatos = filas.filter(f=>f.anual!=null);
  const general = media(conDatos.map(f=>f.anual));
  const generalTri = [0,1,2].map(i=>media(filas.map(f=>f.fin[i])));
  const mejor = conDatos[0], peor = conDatos.length>1 ? conDatos[conDatos.length-1] : null;
  const nEP = filas.reduce((n,f)=>n+f.tr.filter(x=>x.estado==="ep").length,0);

  const avisos = [];
  filas.forEach(f=>{
    f.tr.forEach((x,i)=>{
      if (x.estado==="ep") avisos.push({k:0,tono:"danger",txt:`${f.m.nombre} quedó en E.P. en el ${TRI_LBL[i]} (promedio ${fmtP(x.base)}).`});
      else if (x.estado==="curso" && x.final<6) avisos.push({k:1,tono:"warn",txt:`${f.m.nombre} viene en ${fmtP(x.final)} en el ${TRI_LBL[i]}: todavía se puede levantar.`});
    });
    if (f.anual!=null && f.anual>=6 && f.anual<6.5) avisos.push({k:1,tono:"warn",txt:`${f.m.nombre} está justa: ${fmtP(f.anual)} de promedio anual.`});
    if (f.delta!=null && f.delta<=-1) avisos.push({k:1,tono:"warn",txt:`${f.m.nombre} bajó ${fmtP(-f.delta)} puntos respecto del trimestre anterior.`});
    if (f.delta!=null && f.delta>=1)  avisos.push({k:2,tono:"ok",txt:`${f.m.nombre} subió ${fmtP(f.delta)} puntos respecto del trimestre anterior.`});
  });
  avisos.sort((a,b)=>a.k-b.k);

  // Gráfico de evolución
  const W=600,H=250,L=34,R=26,T=14,B=30, paso=(H-T-B)/9;
  const X = i => L + i*((W-L-R)/2), Y = v => T + (10-v)*paso;
  const trazo = vals => { let d="",prev=false; vals.forEach((v,i)=>{ if(v==null){prev=false;return;} d+=`${prev?"L":"M"} ${X(i)} ${Y(v)} `; prev=true; }); return d; };
  const hayDatos = filas.some(f=>f.fin.some(v=>v!=null));

  // Distribución y tipos
  const numericas = (calificaciones||[]).filter(esN);
  const dist = Array(11).fill(0);
  numericas.forEach(c=>{ const v=Math.round(Number(c.valor)); if (v>=1&&v<=10) dist[v]++; });
  const maxD = Math.max(1,...dist);
  const aprob = numericas.filter(c=>Number(c.valor)>=6).length;
  const porTipo = {};
  numericas.forEach(c=>{ const k=c.tipo||"Otra"; (porTipo[k]=porTipo[k]||[]).push(Number(c.valor)); });
  const tipos = Object.entries(porTipo).map(([k,vs])=>({k,n:vs.length,v:vs.reduce((a,b)=>a+b,0)/vs.length})).sort((a,b)=>b.v-a.v);

  const celda = x => x.final==null ? <span style={{color:t.text4}}>—</span>
    : x.estado==="ep" ? <span className="chip" style={{background:"var(--danger-bg)",color:"var(--danger-fg)"}} title={`Promedio ${fmtP(x.base)}`}>E.P.</span>
    : <span style={{fontFamily:"'DM Mono',monospace",fontWeight:700,color:col(x.final)}} title={x.estado==="recuperado"?`Recuperado (promedio ${fmtP(x.base)})`:x.estado==="curso"?"Trimestre en curso":undefined}>
        {fmtP(x.final)}{x.estado==="recuperado"&&<span style={{fontSize:10}}> ↺</span>}{x.estado==="curso"&&<span style={{color:t.text4,fontSize:10}}> *</span>}
      </span>;
  const tend = d => d==null ? <span style={{color:t.text4}}>—</span>
    : Math.abs(d)<0.25 ? <span style={{color:t.text3,fontSize:12}}>→ igual</span>
    : d>0 ? <span style={{color:"var(--ok-fg)",fontWeight:700,fontSize:12}}>↑ +{fmtP(d)}</span>
    : <span style={{color:"var(--danger-fg)",fontWeight:700,fontSize:12}}>↓ −{fmtP(-d)}</span>;

  const imprimirAnual = () => {
    const cel = x => x.final==null ? "—" : x.estado==="ep" ? "E.P." : fmtP(x.final);
    const rows = filas.map(f=>`<tr><td>${f.m.nombre}</td><td>${cel(f.tr[0])}</td><td>${cel(f.tr[1])}</td><td>${cel(f.tr[2])}</td><td style="font-weight:700">${f.anual!=null?f.anual.toFixed(2):"—"}</td></tr>`).join("");
    const w = window.open("","_blank");
    if (!w) { avisar("El navegador bloqueó la ventana. Permití las ventanas emergentes para imprimir."); return; }
    w.document.write(`<!DOCTYPE html><html><head><title>EduTrack — Resumen anual</title>
      <style>body{font-family:sans-serif;padding:32px;color:#0F172A}h1{font-size:20px;margin-bottom:4px}h2{font-size:14px;color:#64748B;font-weight:400;margin-bottom:24px}
      table{width:100%;border-collapse:collapse}th{text-align:left;font-size:11px;color:#94A3B8;text-transform:uppercase;padding:6px 10px;border-bottom:2px solid #F1F5F9}
      td{padding:8px 10px;font-size:13px;border-bottom:1px solid #F8FAFC}</style></head>
      <body><h1>EduTrack — Resumen anual</h1>
      <h2>${config?.alumno||""} · ${config?.nombre||""} · ${config?.anio||""}</h2>
      <table><thead><tr><th>Materia</th><th>1°T</th><th>2°T</th><th>3°T</th><th>Promedio anual</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <p style="font-size:12px;margin-top:14px">Promedio general: <b>${general!=null?general.toFixed(2):"—"}</b></p>
      <p style="font-size:11px;color:#94A3B8">Generado por EduTrack · ${new Date().toLocaleDateString("es-AR")}</p>
      <script>window.onload=function(){window.print();}<\/script>
      </body></html>`);
    w.document.close();
  };

  const tt = {danger:["var(--danger-bg)","var(--danger-fg)","var(--danger-bd)"],warn:["var(--warn-bg)","var(--warn-fg)","var(--warn-bd)"],ok:["var(--ok-bg)","var(--ok-fg)","var(--ok-bd)"]};
  const ttl = {fontWeight:700,fontSize:14,color:t.text,marginBottom:12};

  return (
    <div>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4,flexWrap:"wrap",gap:8}}>
        <div className="sec-title"><span className="sec-ic"><Icon name="trending" size={19}/></span>Estadísticas</div>
        <button className="btn btn-ghost" onClick={imprimirAnual}><span className="seg-ic"><Icon name="file" size={15}/></span>Imprimir / PDF</button>
      </div>
      <div className="sec-sub">Cómo venís en el año: promedios, evolución y qué mirar de cerca.</div>

      <div className="gst" style={{marginBottom:16}}>
        <KPI label="Promedio general" value={general!=null?general.toFixed(2):"—"} color={col(general)} sub="promedio de tus materias" big icon="award" tema={t}/>
        <KPI label="Mejor materia" value={mejor?fmtP(mejor.anual):"—"} color="var(--ok-fg)" sub={mejor?mejor.m.nombre:"Sin datos"} icon="trending" tema={t}/>
        <KPI label="A reforzar" value={peor?fmtP(peor.anual):"—"} color={peor?col(peor.anual):t.text4} sub={peor?peor.m.nombre:"Sin datos"} icon="chart" tema={t}/>
        <KPI label="En E.P." value={nEP} color={nEP?"var(--danger-fg)":"var(--ok-fg)"} sub={nEP?(nEP===1?"materia en proceso":"casos en proceso"):"ninguna en proceso"} icon="alert" tema={t}/>
      </div>

      {avisos.length>0&&(
        <div className="card" style={{marginBottom:16}}>
          <div style={ttl}>Para tener en cuenta</div>
          <div style={{display:"flex",flexDirection:"column",gap:7}}>
            {avisos.slice(0,6).map((a,i)=>(
              <div key={i} style={{display:"flex",gap:10,alignItems:"flex-start",background:tt[a.tono][0],border:`1px solid ${tt[a.tono][2]}`,color:tt[a.tono][1],borderRadius:12,padding:"9px 12px",fontSize:13,fontWeight:500,lineHeight:1.4}}>
                <span style={{flexShrink:0,marginTop:1}}><Icon name={a.tono==="ok"?"check":"alert"} size={15}/></span>{a.txt}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card" style={{marginBottom:16}}>
        <div style={ttl}>Evolución por trimestre</div>
        {!hayDatos ? <div style={{color:t.text4,fontSize:13}}>Cargá notas para ver cómo evolucionan tus materias.</div> : (<>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{display:"block",maxHeight:300}} role="img" aria-label="Evolución de los promedios por trimestre">
            <rect x={L} y={Y(6)} width={W-L-R} height={H-B-Y(6)} fill="var(--danger-fg)" opacity={0.06}/>
            {[2,4,6,8,10].map(v=>(
              <g key={v}>
                <line x1={L} y1={Y(v)} x2={W-R} y2={Y(v)} stroke={t.border} strokeWidth={v===6?1.5:1} strokeDasharray={v===6?"5 4":undefined}/>
                <text x={L-8} y={Y(v)+4} textAnchor="end" fontSize={11} fill={t.text4}>{v}</text>
              </g>
            ))}
            {[0,1,2].map(i=><text key={i} x={X(i)} y={H-8} textAnchor="middle" fontSize={12} fill={t.text3}>{TRI_LBL[i]}</text>)}
            {filas.filter(f=>!ocultas[f.m.id]).map(f=>(
              <g key={f.m.id}>
                <path d={trazo(f.fin)} fill="none" stroke={f.m.color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" opacity={0.9}/>
                {f.fin.map((v,i)=>v==null?null:(
                  <circle key={i} cx={X(i)} cy={Y(v)} r={4} fill={f.m.color} stroke={t.card} strokeWidth={1.5}><title>{f.m.nombre} · {TRI_LBL[i]}: {fmtP(v)}</title></circle>
                ))}
              </g>
            ))}
            {!ocultas.general&&(
              <g>
                <path d={trazo(generalTri)} fill="none" stroke={t.text} strokeWidth={2.6} strokeDasharray="7 5" strokeLinecap="round"/>
                {generalTri.map((v,i)=>v==null?null:(
                  <g key={i}>
                    <circle cx={X(i)} cy={Y(v)} r={5.5} fill={t.card} stroke={t.text} strokeWidth={2.2}><title>Promedio general · {TRI_LBL[i]}: {v.toFixed(2)}</title></circle>
                    <text x={X(i)} y={Y(v)-11} textAnchor="middle" fontSize={12} fontWeight={700} fill={t.text}>{v.toFixed(1)}</text>
                  </g>
                ))}
              </g>
            )}
          </svg>
          <div style={{display:"flex",flexWrap:"wrap",gap:7,marginTop:10}}>
            <button className="est-chip" onClick={()=>setOcultas(o=>({...o,general:!o.general}))} style={{opacity:ocultas.general?.45:1,fontWeight:700}} aria-pressed={!ocultas.general}>
              <span style={{width:14,borderTop:`2.5px dashed ${t.text}`}}/>General
            </button>
            {filas.map(f=>(
              <button key={f.m.id} className="est-chip" onClick={()=>setOcultas(o=>({...o,[f.m.id]:!o[f.m.id]}))} style={{opacity:ocultas[f.m.id]?.45:1}} aria-pressed={!ocultas[f.m.id]}>
                <span style={{width:9,height:9,borderRadius:"50%",background:f.m.color}}/>{f.m.nombre}
              </button>
            ))}
          </div>
          <div style={{fontSize:11.5,color:t.text4,marginTop:8}}>Tocá una materia para mostrarla u ocultarla. La zona roja es por debajo de 6.</div>
        </>)}
      </div>

      <div className="card" style={{marginBottom:16}}>
        <div style={ttl}>Materias</div>
        <div className="tscroll">
          <table>
            <thead><tr>
              <th>Materia</th><th style={{textAlign:"center"}}>1°T</th><th style={{textAlign:"center"}}>2°T</th><th style={{textAlign:"center"}}>3°T</th>
              <th style={{textAlign:"center"}}>Anual</th><th style={{textAlign:"center"}}>Tendencia</th>
            </tr></thead>
            <tbody>
              {filas.map((f,i)=>(
                <tr key={f.m.id}>
                  <td><div style={{display:"flex",alignItems:"center",gap:8}}>
                    <span style={{width:20,textAlign:"right",fontSize:11,color:t.text4,fontWeight:700}}>{f.anual!=null?i+1:""}</span>
                    <span style={{width:8,height:8,borderRadius:"50%",background:f.m.color,flexShrink:0}}/>
                    <span style={{fontSize:13,fontWeight:600,color:t.text}}>{f.m.nombre}</span>
                  </div></td>
                  {f.tr.map((x,k)=><td key={k} style={{textAlign:"center",fontSize:13}}>{celda(x)}</td>)}
                  <td style={{textAlign:"center",fontFamily:"'DM Mono',monospace",fontWeight:800,fontSize:14,color:col(f.anual)}}>{f.anual!=null?fmtP(f.anual):"—"}</td>
                  <td style={{textAlign:"center"}}>{tend(f.delta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{marginTop:8,fontSize:11.5,color:t.text4,lineHeight:1.6}}>
          Ordenadas de mayor a menor promedio anual. * trimestre en curso · ↺ recuperado · E.P. en proceso.
          {nLit>0&&<> Las materias con escala literal no entran en las estadísticas.</>}
        </div>
      </div>

      <div className="g2">
        <div className="card">
          <div style={ttl}>Distribución de notas</div>
          {numericas.length===0 ? <div style={{color:t.text4,fontSize:13}}>Sin notas todavía.</div> : (<>
            <div style={{display:"flex",alignItems:"flex-end",gap:5,height:120}}>
              {[1,2,3,4,5,6,7,8,9,10].map(n=>(
                <div key={n} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"flex-end",height:"100%"}} title={`${dist[n]} ${dist[n]===1?"nota":"notas"} de ${n}`}>
                  <span style={{fontSize:11,fontWeight:700,color:dist[n]?t.text2:t.text4,marginBottom:3}}>{dist[n]||""}</span>
                  <div style={{width:"100%",height:`${Math.max(dist[n]?6:2,dist[n]/maxD*88)}px`,borderRadius:6,background:n>=7?"var(--ok-fg)":n===6?"var(--warn-fg)":"var(--danger-fg)",opacity:dist[n]?1:.25}}/>
                </div>
              ))}
            </div>
            <div style={{display:"flex",gap:5,marginTop:5}}>{[1,2,3,4,5,6,7,8,9,10].map(n=><span key={n} style={{flex:1,textAlign:"center",fontSize:11,color:t.text3,fontFamily:"'DM Mono',monospace"}}>{n}</span>)}</div>
            <div style={{marginTop:10,fontSize:13,color:t.text2}}>{aprob} de {numericas.length} notas aprobadas ({Math.round(aprob/numericas.length*100)}%).</div>
          </>)}
        </div>
        <div className="card">
          <div style={ttl}>Promedio por tipo de evaluación</div>
          {tipos.length===0 ? <div style={{color:t.text4,fontSize:13}}>Sin notas todavía.</div> : (<>
            <div style={{display:"flex",flexDirection:"column",gap:10}}>
              {tipos.map(x=>(
                <div key={x.k}>
                  <div style={{display:"flex",justifyContent:"space-between",marginBottom:3,fontSize:13}}>
                    <span style={{color:t.text2,fontWeight:500}}>{x.k} <span style={{color:t.text4,fontSize:11}}>({x.n})</span></span>
                    <span style={{fontFamily:"'DM Mono',monospace",fontWeight:700,color:col(x.v)}}>{x.v.toFixed(2)}</span>
                  </div>
                  <div style={{height:7,background:t.hover,borderRadius:99}}><div style={{width:`${x.v/10*100}%`,height:"100%",borderRadius:99,background:col(x.v)}}/></div>
                </div>
              ))}
            </div>
            {tipos.length>1&&<div style={{marginTop:10,fontSize:13,color:t.text2}}>Te va mejor en <b>{tipos[0].k}</b> y más flojo en <b>{tipos[tipos.length-1].k}</b>.</div>}
          </>)}
        </div>
      </div>
    </div>
  );
}


// ════════════════════════════════════════════════════════════════════════════
// CICLOS LECTIVOS (tarjeta dentro de Configuración)
// ════════════════════════════════════════════════════════════════════════════
function CiclosCard({ciclos,cicloActivo,onCambiar,onCrear,onEliminar,tema:t}) {
  const siguiente = String(Math.max(...ciclos.map(Number).filter(Boolean), Number(anioActual()) - 1) + 1);
  const [anio,   setAnio]   = useState(siguiente);
  const [copiar, setCopiar] = useState(true);
  const [error,  setError]  = useState("");
  const hoyAnio = Number(anioActual());

  const crear = () => {
    const err = onCrear(anio, copiar);
    if (err) { setError(err); return; }
    setError(""); setAnio(String(Number(anio) + 1));
  };
  const eliminar = (a) => {
    const txt = window.prompt(`Vas a eliminar el ciclo ${a} con TODAS sus materias, notas, agenda y asistencias. Esto no se puede deshacer.\n\nPara confirmar, escribí el año (${a}):`);
    if (txt === null) return;
    if (txt.trim() !== a) { alert("El año no coincide. No se eliminó nada."); return; }
    onEliminar(a);
  };

  return (
    <div className="card" style={{marginBottom:14}}>
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}>
        <Icon name="folder" size={18} style={{color:"var(--accent)"}}/>
        <div style={{fontWeight:700,fontSize:14,color:t.text}}>Ciclos lectivos</div>
      </div>
      <div style={{fontSize:12.5,color:t.text3,marginBottom:14,lineHeight:1.55}}>
        Cada ciclo guarda sus propias materias, notas, agenda, asistencia, horario y fechas. Al cambiar de ciclo, toda la app muestra solo la información de ese año; los demás quedan guardados.
      </div>

      <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:16}}>
        {[...ciclos].reverse().map(c=>{
          const activo = c===cicloActivo;
          return (
            <div key={c} className={`ciclo-row${activo?" active":""}`}>
              <span className="ciclo-year">{c}</span>
              {activo
                ? <span className="badge" style={{background:"var(--accent)",color:"#fff"}}>Viendo ahora</span>
                : Number(c)<hoyAnio && <span className="badge" style={{background:"var(--warn-bg)",color:"var(--warn-fg)"}}>Anterior</span>}
              <span style={{flex:1}}/>
              {!activo&&<button className="btn btn-ghost" style={{padding:"6px 12px"}} onClick={()=>onCambiar(c)}>Ver este ciclo</button>}
              {!activo&&ciclos.length>1&&<button className="btn btn-danger" style={{padding:"6px 10px"}} title={`Eliminar ciclo ${c}`} onClick={()=>eliminar(c)} aria-label={`Eliminar ciclo ${c}`}><Icon name="trash" size={14}/></button>}
            </div>
          );
        })}
      </div>

      <div style={{borderTop:`1px solid ${t.border}`,paddingTop:14}}>
        <div style={{fontWeight:600,fontSize:13,color:t.text,marginBottom:10}}>Nuevo ciclo lectivo</div>
        <div className="rw">
          <div style={{width:110}}>
            <div className="lbl">Año</div>
            <input className="inp" inputMode="numeric" maxLength={4} value={anio}
              onChange={e=>{setAnio(e.target.value.replace(/\D/g,""));setError("");}}
              onKeyDown={e=>e.key==="Enter"&&crear()} placeholder="2027"
              style={{fontFamily:"'DM Mono',monospace",fontWeight:700}}/>
          </div>
          <button className="btn btn-primary" onClick={crear}><span className="seg-ic"><Icon name="plus" size={15}/></span>Crear ciclo {anio}</button>
        </div>
        <label style={{display:"flex",alignItems:"flex-start",gap:8,marginTop:12,fontSize:12.5,color:t.text2,cursor:"pointer",lineHeight:1.45}}>
          <input type="checkbox" checked={copiar} onChange={e=>setCopiar(e.target.checked)} style={{width:15,height:15,marginTop:2}}/>
          <span>Copiar materias, profesores y horario del ciclo que estás viendo ({cicloActivo}). Las notas, la agenda y la asistencia empiezan vacías.</span>
        </label>
        {error&&<div style={{marginTop:10,fontSize:12.5,fontWeight:600,color:"var(--danger-fg)"}}>{error}</div>}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIGURACIÓN
// ════════════════════════════════════════════════════════════════════════════
function Configuracion({config:configRaw,trimestres:triRaw,diasEspeciales:diasRaw,enlaces:enlacesRaw,upd,user,conectarCalendar,ciclos,cicloActivo,onCambiar,onCrear,onEliminar,onReset,tema:t}) {
  const config         = configRaw || INIT.config;
  const trimestres     = triRaw    || INIT.trimestres;
  const diasEspeciales = diasRaw   || [];
  const enlaces        = enlacesRaw|| [];

  const [formC,setFormC]=useState(config);
  const [formT,setFormT]=useState(trimestres);
  const [formD,setFormD]=useState({fecha:today(),hasta:"",tipo:"feriado",desc:""});
  const [formE,setFormE]=useState({icono:"🔗",nombre:"",url:""});
  const [verPasados,setVerPasados]=useState(false);
  useEffect(()=>{ setFormC(config); setFormT(trimestres); },[cicloActivo]); // eslint-disable-line

  const hoy   = today();
  const ms    = f => new Date(f+"T00:00").getTime();
  const pad   = n => String(n).padStart(2,"0");
  const iso   = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const cap   = x => x.charAt(0).toUpperCase()+x.slice(1);
  const dCorta= f => new Date(f+"T00:00").toLocaleDateString("es-AR",{day:"numeric",month:"short"}).replace(".","");

  // ── Datos personales
  const dirtyC = formC.alumno!==config.alumno || formC.nombre!==config.nombre || !!formC.motivacion!==!!config.motivacion;
  const saveC  = () => { upd("config",{...formC,darkMode:config.darkMode}); avisar("Datos guardados",true); };

  // ── Trimestres
  const dirtyT = JSON.stringify(formT)!==JSON.stringify(trimestres);
  const errT   = formT.map((x,i)=>{
    if (x.inicio && x.fin && x.fin < x.inicio) return "El fin es anterior al inicio";
    if (i>0 && x.inicio && formT[i-1].fin && x.inicio <= formT[i-1].fin) return "Se superpone con el trimestre anterior";
    return null;
  });
  const saveT  = () => {
    if (errT.some(Boolean)) { avisar("Revisá las fechas: hay trimestres con errores"); return; }
    upd("trimestres",formT); avisar("Fechas guardadas",true);
  };
  const triOk  = formT.every(x=>x.inicio&&x.fin&&x.fin>=x.inicio);
  const minT   = triOk ? Math.min(...formT.map(x=>ms(x.inicio))) : 0;
  const maxT   = triOk ? Math.max(...formT.map(x=>ms(x.fin)))    : 1;
  const pos    = f => Math.max(0,Math.min(100,(ms(f)-minT)/((maxT-minT)||1)*100));
  const triCol = ["var(--accent)","var(--violet-fg)","var(--ok-fg)"];
  const triEstado = x => !x.inicio||!x.fin ? null : hoy<x.inicio ? {l:"Próximo",bg:t.hover,c:t.text3} : hoy>x.fin ? {l:"Finalizado",bg:t.hover,c:t.text4} : {l:"En curso",bg:"var(--accent)",c:"#fff"};
  const semanas = x => x.inicio&&x.fin&&x.fin>=x.inicio ? Math.max(1,Math.round((ms(x.fin)-ms(x.inicio))/864e5/7)) : null;

  // ── Días no lectivos (agrupados: un rango de vacaciones = un solo renglón)
  const TIPOS = {
    feriado:    {l:"Feriado",    bg:"var(--warn-bg)", c:"var(--warn-fg)"},
    festivo:    {l:"Festivo",    bg:"var(--ok-bg)",   c:"var(--ok-fg)"},
    vacaciones: {l:"Vacaciones", bg:"var(--info-bg)", c:"var(--info-fg)"},
  };
  const addD = () => {
    if (!formD.fecha) { avisar("Falta completar: fecha"); return; }
    if (formD.hasta && formD.hasta < formD.fecha) { avisar("La fecha final es anterior a la inicial"); return; }
    const fin = formD.hasta || formD.fecha;
    const n   = Math.round((ms(fin)-ms(formD.fecha))/864e5)+1;
    if (n > 120) { avisar("El rango es demasiado largo (máximo 120 días)"); return; }
    const grupo = n>1 ? uid() : undefined;
    const nuevos = [];
    for (let i=0;i<n;i++) { const d=new Date(formD.fecha+"T00:00"); d.setDate(d.getDate()+i); nuevos.push({id:uid(),fecha:iso(d),tipo:formD.tipo,desc:formD.desc,...(grupo?{grupo}:{})}); }
    upd("diasEspeciales",[...diasEspeciales,...nuevos]);
    setFormD(f=>({...f,hasta:"",desc:""}));
  };
  const grupos = (()=>{
    const m = new Map();
    [...diasEspeciales].sort((a,b)=>a.fecha.localeCompare(b.fecha)).forEach(d=>{
      const k = d.grupo || d.id;
      if (!m.has(k)) m.set(k,{k,tipo:d.tipo,desc:d.desc,desde:d.fecha,hasta:d.fecha,ids:[]});
      const g = m.get(k); g.hasta = d.fecha; g.ids.push(d.id);
    });
    return [...m.values()].sort((a,b)=>a.desde.localeCompare(b.desde));
  })();
  const pasados  = grupos.filter(g=>g.hasta<hoy);
  const visibles = verPasados ? grupos : grupos.filter(g=>g.hasta>=hoy);
  const porMes   = [];
  visibles.forEach(g=>{
    const lbl = cap(new Date(g.desde+"T00:00").toLocaleDateString("es-AR",{month:"long",year:"numeric"}));
    const ult = porMes[porMes.length-1];
    if (ult && ult.lbl===lbl) ult.items.push(g); else porMes.push({lbl,items:[g]});
  });

  const reset = () => {
    if (!window.confirm(`¿Resetear todos los datos del ciclo ${cicloActivo}? Los demás ciclos no se tocan.`)) return;
    onReset();
  };
  const irA = id => document.getElementById(id)?.scrollIntoView({behavior:"smooth",block:"start"});
  const gcalOn = !!localStorage.getItem("gcal_token");
  const titulo = (icon,txt,extra) => (
    <div style={{display:"flex",alignItems:"center",gap:9,marginBottom:12}}>
      <span className="sec-ic" style={{width:30,height:30,borderRadius:9}}><Icon name={icon} size={16}/></span>
      <div style={{fontWeight:800,fontSize:15,color:t.text,flex:1}}>{txt}</div>{extra}
    </div>
  );

  return (
    <div>
      <div className="sec-title"><span className="sec-ic"><Icon name="sliders" size={19}/></span>Configuración</div>
      <div className="sec-sub">Tu cuenta, los ciclos lectivos y el calendario escolar.</div>

      <div style={{display:"flex",gap:6,overflowX:"auto",paddingBottom:4,marginBottom:14}}>
        {[["cfg-perfil","Perfil"],["cfg-ciclos","Ciclos"],["cfg-tri","Trimestres"],["cfg-dias","Feriados"],["cfg-links","Enlaces"]].map(([id,l])=>(
          <button key={id} className="est-chip" style={{whiteSpace:"nowrap"}} onClick={()=>irA(id)}>{l}</button>
        ))}
      </div>

      {/* ───────── Perfil + cuenta ───────── */}
      <div id="cfg-perfil" className="g2" style={{marginBottom:14,scrollMarginTop:70}}>
        <div className="card">
          {titulo("users","Datos personales")}
          <div style={{marginBottom:10}}><div className="lbl">Nombre</div><input className="inp" value={formC.alumno} onChange={e=>setFormC(f=>({...f,alumno:e.target.value}))}/></div>
          <div style={{marginBottom:12}}><div className="lbl">Institución</div><input className="inp" value={formC.nombre} onChange={e=>setFormC(f=>({...f,nombre:e.target.value}))}/></div>
          <div style={{display:"flex",alignItems:"center",gap:12,padding:"10px 0",borderTop:`1px solid ${t.border}`}}>
            <div style={{flex:1}}>
              <div style={{fontSize:13,fontWeight:600,color:t.text}}>Frase motivacional</div>
              <div style={{fontSize:12,color:t.text3}}>Se muestra en el Resumen.</div>
            </div>
            <button className={`switch${formC.motivacion?" on":""}`} role="switch" aria-checked={!!formC.motivacion} aria-label="Frase motivacional" onClick={()=>setFormC(f=>({...f,motivacion:!f.motivacion}))}/>
          </div>
          <button className="btn btn-primary" disabled={!dirtyC} style={{opacity:dirtyC?1:.45,marginTop:4}} onClick={saveC}>{dirtyC?"Guardar cambios":"Sin cambios"}</button>
        </div>

        <div className="card">
          {titulo("cloud","Cuenta y sincronización")}
          <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:14}}>
            <Avatar user={user} size={46}/>
            <div style={{minWidth:0}}>
              <div style={{fontWeight:700,fontSize:14,color:t.text}}>{user.displayName}</div>
              <div style={{fontSize:12,color:t.text3,overflow:"hidden",textOverflow:"ellipsis"}}>{user.email}</div>
            </div>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:10,padding:"12px",borderRadius:12,background:t.hover,border:`1px solid ${t.border}`}}>
            <svg width="22" height="22" viewBox="0 0 48 48" style={{flexShrink:0}}><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.16C6.51 42.68 14.62 48 24 48z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.16C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.33 2.56 13.22l7.98 6.16C12.43 13.72 17.74 9.5 24 9.5z"/></svg>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:13,fontWeight:700,color:t.text}}>Google Calendar</div>
              <div style={{fontSize:12,color:gcalOn?"var(--ok-fg)":t.text3,display:"flex",alignItems:"center",gap:5}}>
                {gcalOn&&<Icon name="check" size={12}/>}{gcalOn?"Conectado":"Sin conectar"}
              </div>
            </div>
            {gcalOn
              ? <button className="btn btn-ghost" style={{padding:"6px 12px",fontSize:12}} onClick={()=>{localStorage.removeItem("gcal_token");window.location.reload();}}>Desconectar</button>
              : <button className="btn btn-primary" style={{padding:"6px 12px",fontSize:12}} onClick={conectarCalendar}>Conectar</button>}
          </div>
          <div style={{fontSize:12,color:t.text3,marginTop:8,lineHeight:1.5}}>
            {gcalOn?"Las tareas y evaluaciones nuevas de la Agenda se crean solas en tu calendario.":"Conectalo para que lo que cargues en la Agenda aparezca en tu calendario."}
          </div>
        </div>
      </div>

      {/* ───────── Ciclos ───────── */}
      <div id="cfg-ciclos" style={{scrollMarginTop:70}}>
        <CiclosCard ciclos={ciclos} cicloActivo={cicloActivo} onCambiar={onCambiar} onCrear={onCrear} onEliminar={onEliminar} tema={t}/>
      </div>

      {/* ───────── Trimestres ───────── */}
      <div id="cfg-tri" className="card" style={{marginBottom:14,scrollMarginTop:70}}>
        {titulo("calendar",`Trimestres · ${cicloActivo}`)}
        {triOk&&(
          <div style={{margin:"6px 2px 22px"}}>
            <div style={{position:"relative",height:12,borderRadius:99,background:t.hover}}>
              {formT.map((x,i)=>(
                <div key={i} style={{position:"absolute",top:0,bottom:0,left:`${pos(x.inicio)}%`,width:`${Math.max(pos(x.fin)-pos(x.inicio),1.5)}%`,background:triCol[i],borderRadius:99,opacity:.9}}/>
              ))}
              {hoy>=formT[0].inicio&&hoy<=formT[2].fin&&(
                <div style={{position:"absolute",top:-5,left:`${pos(hoy)}%`,width:3,height:22,background:t.text,borderRadius:2,transform:"translateX(-1px)"}}>
                  <span style={{position:"absolute",top:24,left:"50%",transform:"translateX(-50%)",fontSize:10,fontWeight:800,color:t.text,whiteSpace:"nowrap"}}>Hoy</span>
                </div>
              )}
            </div>
          </div>
        )}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(230px,1fr))",gap:12}}>
          {[0,1,2].map(i=>{
            const x=formT[i], est=triEstado(x), sem=semanas(x);
            return (
              <div key={i} style={{border:`1.5px solid ${errT[i]?"var(--danger-fg)":t.border}`,borderRadius:14,padding:"12px 12px 10px",background:t.card,position:"relative",overflow:"hidden"}}>
                <div style={{position:"absolute",left:0,top:0,right:0,height:4,background:triCol[i]}}/>
                <div style={{display:"flex",alignItems:"center",gap:8,margin:"4px 0 10px"}}>
                  <span style={{width:24,height:24,borderRadius:8,background:triCol[i],color:"#fff",display:"grid",placeItems:"center",fontSize:12,fontWeight:800}}>{i+1}</span>
                  <span style={{fontWeight:700,fontSize:13.5,color:t.text,flex:1}}>{TRI_LBL[i]}</span>
                  {est&&<span className="badge" style={{background:est.bg,color:est.c}}>{est.l}</span>}
                </div>
                <div className="rw">
                  <div style={{flex:1}}><div className="lbl">Inicio</div>
                    <input type="date" className="inp" value={x.inicio} onChange={e=>setFormT(t2=>t2.map((y,j)=>j===i?{...y,inicio:e.target.value}:y))}/>
                  </div>
                  <div style={{flex:1}}><div className="lbl">Fin</div>
                    <input type="date" className="inp" value={x.fin} onChange={e=>setFormT(t2=>t2.map((y,j)=>j===i?{...y,fin:e.target.value}:y))}/>
                  </div>
                </div>
                <div style={{fontSize:12,marginTop:8,minHeight:16,color:errT[i]?"var(--danger-fg)":t.text3,fontWeight:errT[i]?600:500}}>
                  {errT[i] || (sem?`${sem} ${sem===1?"semana":"semanas"} de clases`:"")}
                </div>
              </div>
            );
          })}
        </div>
        <button className="btn btn-primary" disabled={!dirtyT} style={{opacity:dirtyT?1:.45,marginTop:14}} onClick={saveT}>{dirtyT?"Guardar fechas":"Sin cambios"}</button>
      </div>

      {/* ───────── Feriados y vacaciones ───────── */}
      <div id="cfg-dias" className="card" style={{marginBottom:14,scrollMarginTop:70}}>
        {titulo("calendar","Feriados, vacaciones y días especiales")}
        <div style={{fontSize:12.5,color:t.text3,marginBottom:12,lineHeight:1.5}}>
          Aparecen marcados en el calendario de la Agenda y en la pantalla Hoy. Para vacaciones largas completá "Hasta" y se carga todo el período de una vez.
        </div>
        <div style={{display:"flex",gap:6,marginBottom:12,flexWrap:"wrap"}}>
          {Object.entries(TIPOS).map(([k,v])=>{
            const on = formD.tipo===k;
            return <button key={k} className="est-chip" onClick={()=>setFormD(f=>({...f,tipo:k}))}
              style={on?{background:v.bg,color:v.c,borderColor:"transparent"}:undefined}>{on&&<Icon name="check" size={12}/>}{v.l}</button>;
          })}
        </div>
        <div className="rw" style={{marginBottom:6}}>
          <div style={{flex:"1 1 140px"}}><div className="lbl">Desde</div><input type="date" className="inp" value={formD.fecha} onChange={e=>setFormD(f=>({...f,fecha:e.target.value}))}/></div>
          <div style={{flex:"1 1 140px"}}><div className="lbl">Hasta (opcional)</div><input type="date" className="inp" value={formD.hasta} min={formD.fecha} onChange={e=>setFormD(f=>({...f,hasta:e.target.value}))}/></div>
          <div style={{flex:"2 1 200px"}}><div className="lbl">Descripción</div>
            <input className="inp" value={formD.desc} onChange={e=>setFormD(f=>({...f,desc:e.target.value}))} onKeyDown={e=>e.key==="Enter"&&addD()} placeholder="Ej: Vacaciones de invierno"/>
          </div>
          <button className="btn btn-primary" onClick={addD}><span className="seg-ic"><Icon name="plus" size={15}/></span>Agregar</button>
        </div>

        {grupos.length===0&&<div style={{textAlign:"center",color:t.text4,fontSize:13,padding:"22px 0 6px"}}>Todavía no cargaste fechas.</div>}
        {grupos.length>0&&visibles.length===0&&<div style={{textAlign:"center",color:t.text4,fontSize:13,padding:"22px 0 6px"}}>No hay fechas próximas.</div>}
        {porMes.map(m=>(
          <div key={m.lbl}>
            <div className="ag-grp" style={{marginTop:16}}>{m.lbl}</div>
            <div className="ag-list" style={{gap:8}}>
              {m.items.map(g=>{
                const cfg=TIPOS[g.tipo]||TIPOS.festivo, rango=g.ids.length>1;
                const d0=new Date(g.desde+"T00:00"), pasado=g.hasta<hoy, activo=g.desde<=hoy&&g.hasta>=hoy;
                return (
                  <div key={g.k} className="hoy-row" style={{"--mc":cfg.c,opacity:pasado?.55:1,padding:"9px 10px 9px 16px"}}>
                    <div style={{textAlign:"center",minWidth:42,lineHeight:1.1}}>
                      <div style={{fontFamily:"'DM Mono',monospace",fontWeight:800,fontSize:20,color:t.text}}>{d0.getDate()}</div>
                      <div style={{fontSize:10,fontWeight:700,textTransform:"uppercase",color:t.text4}}>{d0.toLocaleDateString("es-AR",{month:"short"}).replace(".","")}</div>
                    </div>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontWeight:700,fontSize:14,color:t.text,wordBreak:"break-word"}}>{g.desc||cfg.l}</div>
                      <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",marginTop:3}}>
                        <span className="badge" style={{background:cfg.bg,color:cfg.c}}>{cfg.l}</span>
                        <span style={{fontSize:12,color:t.text3}}>{rango?`${dCorta(g.desde)} – ${dCorta(g.hasta)} · ${g.ids.length} días`:cap(d0.toLocaleDateString("es-AR",{weekday:"long"}))}</span>
                        {activo&&<span className="badge" style={{background:"var(--accent)",color:"#fff"}}>Ahora</span>}
                      </div>
                    </div>
                    <button className="icon-btn" aria-label="Eliminar" title="Eliminar" style={{width:32,height:32,color:"var(--danger-fg)"}}
                      onClick={()=>upd("diasEspeciales",diasEspeciales.filter(x=>!g.ids.includes(x.id)))}><Icon name="trash" size={15}/></button>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {pasados.length>0&&(
          <button className="btn btn-ghost" style={{marginTop:14,fontSize:12}} onClick={()=>setVerPasados(v=>!v)}>
            {verPasados?"Ocultar fechas pasadas":`Mostrar fechas pasadas (${pasados.length})`}
          </button>
        )}
      </div>

      {/* ───────── Enlaces rápidos ───────── */}
      <div id="cfg-links" className="card" style={{marginBottom:14,scrollMarginTop:70}}>
        {titulo("link","Enlaces rápidos")}
        <div style={{fontSize:12.5,color:t.text3,marginBottom:12}}>Accesos directos a la plataforma del colegio, el campus u otras páginas. Aparecen en el Resumen.</div>
        <div className="rw" style={{marginBottom:12}}>
          <div style={{width:58}}>
            <div className="lbl">Ícono</div>
            <input className="inp" value={formE.icono} onChange={e=>setFormE(f=>({...f,icono:e.target.value}))} placeholder="🏫" style={{textAlign:"center",fontSize:18,padding:"7px 4px"}}/>
          </div>
          <div style={{flex:1,minWidth:110}}>
            <div className="lbl">Nombre</div>
            <input className="inp" value={formE.nombre} onChange={e=>setFormE(f=>({...f,nombre:e.target.value}))} placeholder="Plataforma del colegio"/>
          </div>
          <div style={{flex:2,minWidth:140}}>
            <div className="lbl">URL</div>
            <input className="inp" value={formE.url} onChange={e=>setFormE(f=>({...f,url:e.target.value}))} placeholder="https://..."/>
          </div>
          <button className="btn btn-primary" onClick={()=>{
            { const f = faltaMsg([!formE.nombre.trim()&&"nombre", !formE.url.trim()&&"enlace (URL)"].filter(Boolean)); if (f) { avisar(f); return; } }
            upd("enlaces",[...enlaces,{id:uid(),...formE}]);
            setFormE({icono:"🔗",nombre:"",url:""});
          }}><span className="seg-ic"><Icon name="plus" size={15}/></span>Agregar</button>
        </div>
        {enlaces.length===0&&<div style={{textAlign:"center",color:t.text4,fontSize:13,padding:"10px 0"}}>Sin enlaces todavía.</div>}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(230px,1fr))",gap:8}}>
          {enlaces.map(e=>{
            let host=""; try { host=new URL(/^https?:\/\//i.test(e.url)?e.url:`https://${e.url}`).hostname.replace(/^www\./,""); } catch(_) {}
            return (
              <div key={e.id} className="hoy-row" style={{padding:"9px 8px 9px 12px",gap:10}}>
                <span style={{fontSize:22,width:34,height:34,display:"grid",placeItems:"center",borderRadius:10,background:t.hover,flexShrink:0}}>{e.icono}</span>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontWeight:700,fontSize:13.5,color:t.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{e.nombre}</div>
                  <div style={{fontSize:11.5,color:t.text4,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{host||e.url}</div>
                </div>
                <button className="icon-btn" aria-label={`Quitar ${e.nombre}`} title="Quitar" style={{width:30,height:30,color:"var(--danger-fg)"}} onClick={()=>upd("enlaces",enlaces.filter(x=>x.id!==e.id))}><Icon name="trash" size={14}/></button>
              </div>
            );
          })}
        </div>
      </div>

      {/* ───────── Zona de peligro ───────── */}
      <div className="card" style={{border:"1.5px solid var(--danger-bd)",background:"var(--danger-bg)"}}>
        <div style={{display:"flex",alignItems:"center",gap:8,fontWeight:800,fontSize:14,color:"var(--danger-fg)",marginBottom:4}}><Icon name="alert" size={16}/>Zona de peligro</div>
        <div style={{fontSize:12.5,color:t.text2,marginBottom:12,lineHeight:1.5}}>Borra todos los datos del ciclo {cicloActivo} (materias, notas, agenda, asistencia…). Los demás ciclos no se tocan.</div>
        <button className="btn btn-danger" onClick={reset}><span className="seg-ic"><Icon name="trash" size={15}/></span>Resetear ciclo {cicloActivo}</button>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// INFORMES
// ════════════════════════════════════════════════════════════════════════════

function Informes({materias,calificaciones:calsRaw,trimestres:triRaw,config,promedioMat,infoTri,promedioGeneral,colMat,nomMat,tema:t}) {
  const calificaciones = calsRaw || [];
  const trimestres     = triRaw  || INIT.trimestres;

  const [tipo, setTipo] = useState("trimestre");
  const [tri,  setTri]  = useState(1);

  const calsFiltradas = tipo === "anual"
    ? calificaciones
    : calificaciones.filter(c => Number(c.trimestre||1) === tri);

  const esNum = v => v !== "PENDIENTE" && !isNaN(Number(v)) && v?.trim() !== "";

  const notaStyle = (valor) => {
    if (valor === "PENDIENTE") return {display:"inline-block",padding:"2px 9px",borderRadius:99,fontWeight:700,fontSize:12,fontFamily:"'DM Mono',monospace",background:"var(--warn-bg)",color:"var(--warn-fg)"};
    if (!esNum(valor)) return {display:"inline-block",padding:"2px 9px",borderRadius:99,fontWeight:700,fontSize:12,fontFamily:"'DM Mono',monospace",background:"var(--violet-bg)",color:"var(--violet-fg)"};
    const n = Number(valor);
    return {display:"inline-block",padding:"2px 9px",borderRadius:99,fontWeight:700,fontSize:12,fontFamily:"'DM Mono',monospace",
      background:n>=7?"var(--ok-bg)":n>=6?"var(--warn-bg)":"var(--danger-bg)",
      color:n>=7?"var(--ok-fg)":n>=6?"var(--warn-fg)":"var(--danger-fg)"};
  };

  const generarPDF = () => {
    const alumno  = esc(config?.alumno || "Estudiante");
    const escuela = esc(config?.nombre || "");
    const anio    = esc(config?.anio   || "");
    const fechaGen = new Date().toLocaleDateString("es-AR",{day:"numeric",month:"long",year:"numeric"});
    const anual   = tipo === "anual";
    const periodo = anual ? "Anual" : TRI_LBL[tri-1];
    const titulo  = `Informe ${periodo} — ${anio}`;
    const colN = v => v===null||v===undefined ? "#94A3B8" : v>=7 ? "#047857" : v>=6 ? "#B45309" : "#B91C1C";
    const bgN  = v => v===null||v===undefined ? "#F1F5F9" : v>=7 ? "#D1FAE5" : v>=6 ? "#FEF3C7" : "#FEE2E2";
    const pill = (txt, color, bg, big) => `<span style="display:inline-block;min-width:${big?46:32}px;text-align:center;padding:${big?"4px 10px":"2px 8px"};border-radius:99px;font-weight:800;font-size:${big?14:11.5}px;font-family:'DM Mono',Consolas,monospace;background:${bg};color:${color}">${txt}</span>`;

    const mats = (materias||[]).filter(m => calsFiltradas.some(c => c.materiaId === m.id));
    const nums = calsFiltradas.filter(c => esNum(c.valor));
    const aprob = nums.filter(c => Number(c.valor) >= 6).length;
    const desap = nums.length - aprob;
    const pend  = calsFiltradas.filter(c => c.valor === "PENDIENTE").length;

    const ps = (materias||[]).map(m => promedioMat(m.id, anual?null:tri)).filter(v=>v!==null);
    const pg = ps.length ? ps.reduce((a,b)=>a+b,0)/ps.length : null;

    const kpi = (label, value, color) => `<div class="kpi"><div class="kpi-l">${label}</div><div class="kpi-v" style="color:${color}">${value}</div></div>`;

    const resumenRows = mats.map(m => {
      const v = promedioMat(m.id, anual?null:tri);
      const triCells = anual ? [1,2,3].map(t2 => { const x = promedioMat(m.id,t2); const it = infoTri(m.id,t2);
        if (it.estado==="ep") return `<td class="c" style="color:#B91C1C;font-weight:700">E.P.</td>`;
        if (it.estado==="recuperado") return `<td class="c" style="color:${colN(x)};font-weight:700">E.P. → ${x.toFixed(1)}</td>`;
        return `<td class="c" style="color:${colN(x)};font-weight:700">${x!==null?x.toFixed(1):"—"}</td>`; }).join("") : "";
      const itT = anual ? null : infoTri(m.id,tri);
      const celdaV = v===null ? '<span class="muted">—</span>'
        : itT?.estado==="ep" ? pill("E.P.","#B91C1C","#FEE2E2")
        : itT?.estado==="recuperado" ? pill(`E.P. → ${fmtP(v)}`,colN(v),bgN(v))
        : pill(fmtP(v),colN(v),bgN(v));
      const n = calsFiltradas.filter(c => c.materiaId === m.id).length;
      return `<tr>
        <td><span class="dot" style="background:${m.color}"></span>${esc(m.nombre)}</td>
        <td class="c muted">${n}</td>
        ${triCells}
        <td class="c">${celdaV}</td>
      </tr>`;
    }).join("");

    const detalle = mats.map(m => {
      const calsM = [...calsFiltradas.filter(c => c.materiaId === m.id)].sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||""));
      const v = promedioMat(m.id, anual?null:tri);
      const rows = calsM.map(c => {
        const n = esNum(c.valor) ? Number(c.valor) : null;
        const isP = c.valor === "PENDIENTE";
        const color = isP ? "#C2410C" : n===null ? "#6D28D9" : colN(n);
        const bg    = isP ? "#FFEDD5" : n===null ? "#EDE9FE" : bgN(n);
        return `<tr>
          <td class="muted nw">${c.fecha?fmtFull(c.fecha):"—"}</td>
          <td class="muted">${esc(c.tipo||"—")}</td>
          <td>${esc(c.desc||"—")}${c.obs?`<div class="obs">Obs.: ${esc(c.obs)}</div>`:""}</td>
          ${anual?`<td class="c muted">${TRI_LBL[(c.trimestre||1)-1]}</td>`:""}
          <td class="c">${pill(isP?"Pend.":esc(c.valor),color,bg)}</td>
        </tr>`;
      }).join("");
      return `<div class="mat">
        <div class="mat-h" style="border-left:5px solid ${m.color}">
          <span class="mat-n">${esc(m.nombre)}</span>
          <span class="mat-p">Promedio ${v!==null?`<b style="color:${colN(v)}">${fmtP(v)}</b>`:"—"}</span>
        </div>
        <table class="det"><thead><tr><th>Fecha</th><th>Tipo</th><th>Descripción</th>${anual?'<th class="c">Trim.</th>':""}<th class="c">Nota</th></tr></thead><tbody>${rows}</tbody></table>
      </div>`;
    }).join("");

    const w = window.open("","_blank");
    w.document.write(`<!DOCTYPE html><html lang="es"><head>
      <meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EduTrack — ${titulo}</title>
      <style>
        *{box-sizing:border-box;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        body{font-family:'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;color:#0F172A;background:#fff;font-size:12px;line-height:1.4}
        .page{max-width:820px;margin:0 auto;padding:0 0 24px}
        .band{background:linear-gradient(135deg,#312E81 0%,#4F46E5 100%);color:#fff;padding:26px 32px 22px;border-radius:0 0 18px 18px}
        .brand{display:flex;align-items:center;gap:9px;font-weight:700;font-size:13px;letter-spacing:.02em;opacity:.95}
        .brand svg{width:26px;height:26px}
        .band h1{font-size:25px;font-weight:800;letter-spacing:-.02em;margin-top:14px}
        .band .sub{font-size:13px;opacity:.85;margin-top:3px}
        .wrap{padding:0 32px}
        .info{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:-16px}
        .info>div{background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:9px 12px;box-shadow:0 2px 8px rgba(15,23,42,.06)}
        .info small{display:block;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#94A3B8}
        .info b{display:block;font-size:12.5px;margin-top:2px;color:#0F172A;word-break:break-word}
        .kpis{display:grid;grid-template-columns:1.4fr repeat(4,1fr);gap:10px;margin-top:16px}
        .kpi{border:1px solid #E2E8F0;border-radius:12px;padding:10px 12px;background:#F8FAFC;text-align:center}
        .kpi.main{background:#EEF2FF;border-color:#C7D2FE}
        .kpi-l{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#64748B}
        .kpi-v{font-size:22px;font-weight:800;font-family:'DM Mono',Consolas,monospace;margin-top:3px;line-height:1.1}
        h2{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:#4F46E5;margin:22px 0 8px;display:flex;align-items:center;gap:8px}
        h2::after{content:"";flex:1;height:1px;background:#E2E8F0}
        table{width:100%;border-collapse:collapse}
        th{text-align:left;font-size:9px;font-weight:700;color:#94A3B8;text-transform:uppercase;letter-spacing:.06em;padding:7px 10px;border-bottom:1.5px solid #E2E8F0}
        td{padding:8px 10px;border-bottom:1px solid #F1F5F9;vertical-align:top}
        .c{text-align:center}.muted{color:#64748B}.nw{white-space:nowrap}
        .dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:8px;vertical-align:-1px}
        .res td{font-weight:600}
        .mat{margin-bottom:14px;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;break-inside:avoid;page-break-inside:avoid}
        .mat-h{display:flex;justify-content:space-between;align-items:center;padding:9px 14px;background:#F8FAFC}
        .mat-n{font-weight:800;font-size:13px}.mat-p{font-size:11px;color:#64748B}.mat-p b{font-size:14px;font-family:'DM Mono',Consolas,monospace}
        .det{table-layout:fixed}.det th:nth-child(1){width:15%}.det th:nth-child(2){width:14%}.det th:last-child{width:13%}.det td{font-size:11.5px}.det tr:last-child td{border-bottom:none}
        .obs{margin-top:4px;padding:4px 8px;background:#FFFBEB;border-left:3px solid #F59E0B;border-radius:4px;font-size:10.5px;color:#475569;white-space:pre-wrap}
        .vacio{text-align:center;color:#94A3B8;padding:30px 0}
        .footer{margin:26px 32px 0;padding-top:10px;border-top:1px solid #E2E8F0;font-size:10px;color:#94A3B8;display:flex;justify-content:space-between}
        @media (max-width:640px){.info{grid-template-columns:repeat(2,1fr)}.kpis{grid-template-columns:repeat(2,1fr)}.band{padding:20px}.wrap{padding:0 16px}.footer{margin:20px 16px 0}}
        @media print{@page{size:A4;margin:0}body{font-size:11.5px}.page{max-width:none}.band{border-radius:0}.wrap{padding:0 14mm}.footer{margin:18px 14mm 0}.info{grid-template-columns:repeat(4,1fr)!important}.kpis{grid-template-columns:1.4fr repeat(4,1fr)!important}}
      </style>
    </head><body><div class="page">
      <div class="band">
        <div class="brand"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/></svg>EduTrack</div>
        <h1>Informe de calificaciones</h1>
        <div class="sub">${periodo === "Anual" ? "Resumen del ciclo lectivo completo" : periodo} · Ciclo lectivo ${anio}</div>
      </div>
      <div class="wrap">
        <div class="info">
          <div><small>Alumno/a</small><b>${alumno}</b></div>
          <div><small>Institución</small><b>${escuela||"—"}</b></div>
          <div><small>Período</small><b>${periodo}</b></div>
          <div><small>Emitido</small><b>${fechaGen}</b></div>
        </div>
        ${mats.length===0 ? '<div class="vacio">Sin calificaciones registradas en este período.</div>' : `
        <div class="kpis">
          <div class="kpi main"><div class="kpi-l">Promedio general</div><div class="kpi-v" style="color:#4338CA">${pg!==null?pg.toFixed(2):"—"}</div></div>
          ${kpi("Notas",calsFiltradas.length,"#0F172A")}
          ${kpi("Aprobadas",aprob,"#047857")}
          ${kpi("Desaprobadas",desap,"#B91C1C")}
          ${kpi("Pendientes",pend,"#C2410C")}
        </div>
        <h2>Promedios por materia</h2>
        <table class="res"><thead><tr><th>Materia</th><th class="c">Notas</th>${anual?'<th class="c">1°T</th><th class="c">2°T</th><th class="c">3°T</th>':""}<th class="c">Promedio</th></tr></thead><tbody>${resumenRows}</tbody></table>
        <h2>Detalle de calificaciones</h2>
        ${detalle}`}
      </div>
      <div class="footer"><span>Informe generado por EduTrack</span><span>${fechaGen}</span></div>
      <script>window.onload=function(){setTimeout(function(){window.print();},300);}<\/script>
    </div></body></html>`);
    w.document.close();
  };

  return (
    <div>
      <div className="sec-title"><span className="sec-ic"><Icon name="file" size={19}/></span>Informes</div>
      <div className="sec-sub">Generá un PDF de tus calificaciones por trimestre o anual.</div>

      <div className="card" style={{marginBottom:14}}>
        <div style={{fontWeight:600,fontSize:13,color:t.text,marginBottom:12}}>¿Qué informe querés generar?</div>
        <div style={{display:"flex",gap:8,marginBottom:tipo==="trimestre"?12:0,flexWrap:"wrap"}}>
          <button className={`btn ${tipo==="trimestre"?"btn-primary":"btn-ghost"}`} style={{flex:1,minWidth:140}} onClick={()=>setTipo("trimestre")}>
            Por trimestre
          </button>
          <button className={`btn ${tipo==="anual"?"btn-primary":"btn-ghost"}`} style={{flex:1,minWidth:140}} onClick={()=>setTipo("anual")}>
            Anual completo
          </button>
        </div>
        {tipo==="trimestre"&&(
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            {[1,2,3].map(t2=>(
              <button key={t2} className={`btn ${tri===t2?"btn-primary":"btn-ghost"}`} style={{flex:1,fontSize:12}} onClick={()=>setTri(t2)}>
                {TRI_LBL[t2-1]}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="card" style={{marginBottom:14}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16,flexWrap:"wrap",gap:8}}>
          <div>
            <div style={{fontWeight:700,fontSize:15,color:t.text}}>
              {tipo==="anual"?`Informe Anual — ${config?.anio||""}`: `Informe ${TRI_LBL[tri-1]} — ${config?.anio||""}`}
            </div>
            <div style={{fontSize:12,color:t.text3,marginTop:2}}>{config?.alumno} · {config?.nombre}</div>
          </div>
          <button className="btn btn-primary" style={{display:"flex",alignItems:"center",gap:8}} onClick={generarPDF}>
            <Icon name="file" size={15}/>Generar PDF
          </button>
        </div>

        <div style={{marginBottom:16}}>
          <div style={{fontSize:10,fontWeight:700,color:t.text4,textTransform:"uppercase",letterSpacing:".05em",marginBottom:8}}>Resumen de promedios</div>
          <div style={{display:"flex",flexDirection:"column",gap:6}}>
            {(materias||[]).map(m=>{
              const v = promedioMat(m.id, tipo==="anual"?null:tri);
              const calsM = calsFiltradas.filter(c=>c.materiaId===m.id);
              if (calsM.length===0) return null;
              return (
                <div key={m.id} style={{display:"flex",alignItems:"center",gap:10,padding:"9px 12px",background:t.hover,borderRadius:10}}>
                  <div style={{width:8,height:8,borderRadius:"50%",background:m.color,flexShrink:0}}/>
                  <span style={{flex:1,fontSize:12,fontWeight:600,color:t.text2}}>{m.nombre}</span>
                  {tipo==="anual"&&(
                    <div style={{display:"flex",gap:8}}>
                      {[1,2,3].map(t2=>{
                        const vt=promedioMat(m.id,t2); const it2=infoTri(m.id,t2);
                        return (
                          <span key={t2} style={{fontSize:10,color:t.text4,fontFamily:"'DM Mono',monospace"}}>
                            {["1°T","2°T","3°T"][t2-1]}: <strong style={{color:it2.estado==="ep"?"var(--danger-fg)":vt?vt>=7?"var(--ok-fg)":vt>=6?"var(--warn-fg)":"var(--danger-fg)":t.text4}}>{it2.estado==="ep"?"E.P.":it2.estado==="recuperado"?`E.P.→${vt.toFixed(1)}`:vt?vt.toFixed(1):"—"}</strong>
                          </span>
                        );
                      })}
                    </div>
                  )}
                  <span style={{fontSize:14,fontWeight:800,fontFamily:"'DM Mono',monospace",color:v?v>=7?"var(--ok-fg)":v>=6?"var(--warn-fg)":"var(--danger-fg)":t.text4}}>
                    {tipo!=="anual"&&infoTri(m.id,tri).estado==="ep"?"E.P.":v?fmtP(v):"—"}
                  </span>
                  <span style={{fontSize:10,color:t.text4}}>({calsM.length} nota{calsM.length!==1?"s":""})</span>
                </div>
              );
            }).filter(Boolean)}
          </div>
          {(()=>{
            const ps=(materias||[]).map(m=>promedioMat(m.id,tipo==="anual"?null:tri)).filter(v=>v!==null);
            const pg=ps.length
              ? ps.reduce((a,b)=>a+b,0)/ps.length
              : null;
            return pg?(
              <div style={{marginTop:10,padding:"10px 14px",background:"var(--info-bg)",border:"1.5px solid var(--info-bd)",borderRadius:10,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <span style={{fontSize:13,fontWeight:600,color:"var(--info-fg)"}}>Promedio General</span>
                <span style={{fontSize:22,fontWeight:800,fontFamily:"'DM Mono',monospace",color:"var(--info-fg)"}}>{pg.toFixed(2)}</span>
              </div>
            ):null;
          })()}
        </div>

        <div>
          <div style={{fontSize:10,fontWeight:700,color:t.text4,textTransform:"uppercase",letterSpacing:".05em",marginBottom:10}}>Detalle de calificaciones</div>
          {(materias||[]).map(m=>{
            const calsM=[...calsFiltradas.filter(c=>c.materiaId===m.id)].sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||""));
            if (calsM.length===0) return null;
            return (
              <div key={m.id} style={{marginBottom:14}}>
                <div style={{display:"flex",alignItems:"center",gap:7,padding:"6px 0",borderBottom:`1.5px solid ${t.border}`,marginBottom:6}}>
                  <div style={{width:8,height:8,borderRadius:"50%",background:m.color}}/>
                  <span style={{fontWeight:700,fontSize:12,color:t.text}}>{m.nombre}</span>
                </div>
                <div style={{display:"flex",flexDirection:"column",gap:5}}>
                  {calsM.map(c=>(
                    <div key={c.id} style={{display:"flex",alignItems:"center",gap:10,paddingLeft:14}}>
                      <span style={notaStyle(c.valor)}>{c.valor}</span>
                      <div style={{flex:1,minWidth:0}}>
                        <span style={{fontSize:11,color:t.text2}}>{c.desc||c.tipo||"—"}</span>
                        {c.tipo&&c.desc&&<span style={{fontSize:10,color:t.text4}}> · {c.tipo}</span>}
                        {c.obs&&<div style={{fontSize:10,color:t.text3,marginTop:2,whiteSpace:"pre-wrap"}}>{c.obs}</div>}
                      </div>
                      <span style={{fontSize:10,color:t.text4,fontFamily:"'DM Mono',monospace",whiteSpace:"nowrap"}}>{c.fecha?fmtFull(c.fecha):"—"}</span>
                      {tipo==="anual"&&<span style={{fontSize:9,color:t.text4,background:t.hover,padding:"1px 5px",borderRadius:99}}>{TRI_LBL[(c.trimestre||1)-1]}</span>}
                    </div>
                  ))}
                </div>
              </div>
            );
          }).filter(Boolean)}
          {calsFiltradas.length===0&&(
            <div style={{textAlign:"center",color:t.text4,fontSize:13,padding:"20px 0"}}>
              Sin calificaciones para {tipo==="anual"?"el año":`el ${TRI_LBL[tri-1]}`}.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
