import { useState, useEffect, useMemo, useCallback } from "react";
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, signOut, onAuthStateChanged } from "firebase/auth";
import { getFirestore, doc, setDoc, onSnapshot, enableIndexedDbPersistence } from "firebase/firestore";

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
enableIndexedDbPersistence(db).catch(err => {
  if (err.code === "failed-precondition") {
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
const TIPOS_EVAL = ["Escrita","Oral","Práctica","Conceptual","Desempeño Global","Trabajo Práctico"];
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
  enlaces:[],
  config:{nombre:"Mi Escuela",alumno:"Estudiante",anio:"2026",motivacion:true,darkMode:false},
};

// ── Tema claro/oscuro ─────────────────────────────────────────────────────────
const LIGHT = {
  bg:"#F0F4F8", card:"#ffffff", sidebar:"#ffffff", topbar:"#ffffff",
  border:"#F1F5F9", border2:"#E2E8F0",
  text:"#0F172A", text2:"#334155", text3:"#64748B", text4:"#94A3B8",
  inp:"#F8FAFC", inpBorder:"#E2E8F0", inpText:"#0F172A",
  hover:"#F1F5F9", activeNav:"#EFF6FF", activeNavText:"#2563EB",
  rowHover:"#F8FAFC", tableHead:"#F8FAFC",
  btnGhostBg:"transparent", btnGhostText:"#64748B", btnGhostBorder:"#E2E8F0",
  shadow:"0 1px 3px rgba(0,0,0,.06),0 4px 16px rgba(0,0,0,.04)",
};
const DARK = {
  bg:"#0F172A", card:"#1E293B", sidebar:"#1E293B", topbar:"#1E293B",
  border:"#334155", border2:"#334155",
  text:"#F1F5F9", text2:"#CBD5E1", text3:"#94A3B8", text4:"#64748B",
  inp:"#0F172A", inpBorder:"#334155", inpText:"#F1F5F9",
  hover:"#334155", activeNav:"#1D3461", activeNavText:"#60A5FA",
  rowHover:"#263148", tableHead:"#162032",
  btnGhostBg:"transparent", btnGhostText:"#94A3B8", btnGhostBorder:"#334155",
  shadow:"0 1px 3px rgba(0,0,0,.3),0 4px 16px rgba(0,0,0,.2)",
};

// ── Global CSS ────────────────────────────────────────────────────────────────
const makeCSS = (t) => `
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300..700;1,9..40,300..700&family=DM+Mono:wght@400;500&display=swap');
*{box-sizing:border-box;margin:0;padding:0;}
::-webkit-scrollbar{width:5px;height:5px;}
::-webkit-scrollbar-track{background:${t.border};}
::-webkit-scrollbar-thumb{background:${t.text4};border-radius:3px;}
input,select,textarea,button{font-family:inherit;color:${t.inpText};}
button{cursor:pointer;}
.card{background:${t.card};border-radius:16px;box-shadow:${t.shadow};padding:20px;}
.badge{display:inline-block;padding:2px 10px;border-radius:99px;font-size:11px;font-weight:600;}
.chip{display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:99px;font-size:11px;font-weight:600;}
.btn{padding:8px 16px;border-radius:10px;border:none;font-size:13px;font-weight:600;transition:all .15s;white-space:nowrap;}
.btn-primary{background:#3B82F6;color:#fff;} .btn-primary:hover{background:#2563EB;}
.btn-ghost{background:${t.btnGhostBg};color:${t.btnGhostText};border:1.5px solid ${t.btnGhostBorder};} .btn-ghost:hover{border-color:${t.text4};background:${t.hover};}
.btn-danger{background:#FEE2E2;color:#DC2626;border:none;} .btn-danger:hover{background:#FECACA;}
.inp{width:100%;padding:9px 12px;border-radius:10px;border:1.5px solid ${t.inpBorder};font-size:13px;outline:none;transition:border .15s;background:${t.inp};color:${t.inpText};}
.inp:focus{border-color:#3B82F6;background:${t.card};}
.inp option{background:${t.card};color:${t.inpText};}
.lbl{font-size:11px;font-weight:600;color:${t.text3};text-transform:uppercase;letter-spacing:.05em;margin-bottom:5px;}
.rw{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;}
.sec-title{font-size:20px;font-weight:700;color:${t.text};margin-bottom:4px;}
.sec-sub{font-size:13px;color:${t.text3};margin-bottom:18px;}
table{width:100%;border-collapse:collapse;}
th{text-align:left;font-size:11px;font-weight:700;color:${t.text4};text-transform:uppercase;letter-spacing:.06em;padding:8px 12px;border-bottom:1.5px solid ${t.border};background:${t.tableHead};}
td{padding:10px 12px;font-size:13px;color:${t.text2};border-bottom:1px solid ${t.border};}
tr:last-child td{border-bottom:none;} tr:hover td{background:${t.rowHover};}
.nav-item{display:flex;align-items:center;gap:10px;padding:9px 14px;border-radius:10px;cursor:pointer;transition:all .15s;font-size:13px;font-weight:500;color:${t.text3};border:none;background:none;width:100%;text-align:left;}
.nav-item:hover{background:${t.hover};color:${t.text};} .nav-item.active{background:${t.activeNav};color:${t.activeNavText};font-weight:700;}
.sidebar{width:220px;background:${t.sidebar};display:flex;flex-direction:column;border-right:1.5px solid ${t.border};padding:20px 12px;gap:2px;position:fixed;top:0;left:0;height:100vh;z-index:200;overflow-y:auto;transition:transform .25s ease;}
.main-wrap{margin-left:220px;min-height:100vh;background:${t.bg};}
.topbar{display:none;position:fixed;top:0;left:0;right:0;height:56px;background:${t.topbar};border-bottom:1.5px solid ${t.border};z-index:199;align-items:center;padding:0 14px;gap:10px;}
.page-body{padding:28px 28px 60px;}
.overlay{display:none;position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:198;}
.bottom-nav{display:none;position:fixed;bottom:0;left:0;right:0;background:${t.topbar};border-top:1.5px solid ${t.border};z-index:200;padding:4px 0 env(safe-area-inset-bottom,4px);}
.bn-inner{display:flex;justify-content:space-around;}
.bn-item{display:flex;flex-direction:column;align-items:center;gap:1px;padding:5px 8px;border-radius:8px;cursor:pointer;border:none;background:none;flex:1;font-size:9px;font-weight:600;color:${t.text4};transition:color .15s;}
.bn-item.active{color:#3B82F6;}
.bn-icon{font-size:19px;line-height:1;}
.tscroll{overflow-x:auto;-webkit-overflow-scrolling:touch;}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:16px;}
.gkpi{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;}
.gcals{display:grid;grid-template-columns:1fr 260px;gap:16px;}
.gasist{display:grid;grid-template-columns:260px 1fr;gap:16px;}
.saving-dot{width:7px;height:7px;border-radius:50%;background:#10B981;display:inline-block;animation:pulse 1.5s infinite;}
@keyframes pulse{0%,100%{opacity:1;}50%{opacity:.25;}}
.info-box{background:#EFF6FF;border:1.5px solid #BFDBFE;border-radius:10px;padding:10px 14px;font-size:12px;color:#1E40AF;}
@media(max-width:768px){
  .sidebar{transform:translateX(-100%);}
  .sidebar.open{transform:translateX(0);}
  .overlay.open{display:block;}
  .main-wrap{margin-left:0;}
  .topbar{display:flex;}
  .page-body{padding:64px 12px 76px;}
  .bottom-nav{display:block;}
  .g2{grid-template-columns:1fr;}
  .gkpi{grid-template-columns:repeat(2,1fr);}
  .gcals{grid-template-columns:1fr;}
  .gasist{grid-template-columns:1fr;}
  .sec-title{font-size:17px;}
  .card{padding:12px;}
  .btn{padding:7px 10px;font-size:12px;}
  th,td{padding:6px 8px;font-size:11px;}
  .hm{display:none!important;}
  .inp{padding:8px 10px;font-size:13px;}
  select.inp{max-width:100%;}
  .rw{gap:8px;}
  .lbl{font-size:10px;}
}
@media(max-width:480px){
  .gkpi{grid-template-columns:repeat(2,1fr);}
}
`;

// ════════════════════════════════════════════════════════════════════════════
// LOGIN
// ════════════════════════════════════════════════════════════════════════════
function LoginScreen({ onLogin, loading, tema }) {
  const t = tema;
  return (
    <div style={{minHeight:"100vh",background:t.bg,display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
      <div style={{background:t.card,borderRadius:20,boxShadow:t.shadow,maxWidth:380,width:"100%",textAlign:"center",padding:"44px 36px"}}>
        <div style={{fontSize:52,marginBottom:10}}>🎓</div>
        <div style={{fontSize:26,fontWeight:800,color:t.text,marginBottom:6,letterSpacing:"-.02em"}}>EduTrack</div>
        <div style={{fontSize:13,color:t.text3,marginBottom:32}}>Tu gestor escolar personal · sincronizado ☁️</div>
        {loading
          ? <div style={{color:t.text3,fontSize:13}}>Iniciando sesión...</div>
          : <button className="btn" style={{width:"100%",background:t.card,color:t.text2,border:`1.5px solid ${t.border2}`,display:"flex",alignItems:"center",justifyContent:"center",gap:10,padding:"12px 20px",fontSize:14}} onClick={onLogin}>
              <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.16C6.51 42.68 14.62 48 24 48z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.16C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.33 2.56 13.22l7.98 6.16C12.43 13.72 17.74 9.5 24 9.5z"/></svg>
              Ingresar con Google
            </button>
        }
        <div style={{marginTop:20,fontSize:11,color:t.text4}}>Tus datos se sincronizan entre todos tus dispositivos.</div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// ROOT
// ════════════════════════════════════════════════════════════════════════════
export default function App() {
  const [user,         setUser]         = useState(null);
  const [authLoading,  setAuthLoading]  = useState(true);
  const [loginLoading, setLoginLoading] = useState(false);
  const [data,         setData]         = useState(INIT);
  const [saving,       setSaving]       = useState(false);
  const [tab,          setTab]          = useState("dashboard");
  const [sideOpen,     setSideOpen]     = useState(false);
  const [askOpen,       setAskOpen]       = useState(false);
  const saveTimer = useMemo(() => ({t:null}), []);

  // ── Hooks SIEMPRE arriba, antes de cualquier return ──
  useEffect(() => onAuthStateChanged(auth, u => { setUser(u); setAuthLoading(false); }), []);

  // Manejar resultado del redirect (solo mobile)
  useEffect(() => {
    getRedirectResult(auth).then(result => {
      if (result?.user) setUser(result.user);
    }).catch(() => {}); // ignorar errores silenciosamente
  }, []);

  useEffect(() => {
    if (!user) return;
    const ref = doc(db, "usuarios", user.uid);
    return onSnapshot(ref, snap => {
      if (snap.exists()) setData(prev => ({...INIT,...prev,...snap.data()}));
    });
  }, [user]);

  const save = useCallback((nd) => {
    if (!user) return;
    clearTimeout(saveTimer.t);
    setSaving(true);
    saveTimer.t = setTimeout(async () => {
      try { await setDoc(doc(db,"usuarios",user.uid), nd, {merge:true}); }
      catch(e) { console.error(e); }
      setSaving(false);
    }, 900);
  }, [user]);

  const upd = useCallback((key, val) => {
    setData(prev => { const next={...prev,[key]:val}; save(next); return next; });
  }, [save]);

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

  const {materias,calificaciones,agenda,asistencia,asistenciaMateria,trimestres,diasEspeciales,config,objetivos,enlaces,horario,profesores} = data;
  const darkMode = config?.darkMode || false;
  const tema = darkMode ? DARK : LIGHT;

  const redondearMedio = (v) => Math.ceil(v * 2) / 2;

  const promedioMat = useCallback((matId, tri=null) => {
    const mat = (materias||[]).find(m=>m.id===matId);
    if (mat?.escala === "literal") return null;
    const ns = (calificaciones||[]).filter(c =>
      c.materiaId===matId &&
      c.valor!=="PENDIENTE" &&
      !isNaN(Number(c.valor)) &&
      c.valor?.trim() !== "" &&
      (tri===null||c.trimestre===tri)
    ).map(c=>Number(c.valor));
    return ns.length ? redondearMedio(ns.reduce((a,b)=>a+b,0)/ns.length) : null;
  }, [calificaciones, materias]);

  const promedioGeneral = useMemo(() => {
    const ps = (materias||[]).map(m=>promedioMat(m.id)).filter(v=>v!==null);
    return ps.length ? (ps.reduce((a,b)=>a+b,0)/ps.length).toFixed(2) : "—";
  }, [calificaciones,materias,promedioMat]);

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

  // ── Returns condicionales DESPUÉS de todos los hooks ──
  if (authLoading) return (
    <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",background:LIGHT.bg,flexDirection:"column",gap:12}}>
      <div style={{fontSize:40}}>🎓</div>
      <div style={{fontSize:13,color:"#64748B"}}>Cargando EduTrack...</div>
    </div>
  );

  if (!user) return (
    <>
      <style>{makeCSS(LIGHT)}</style>
      <LoginScreen onLogin={login} loading={loginLoading} tema={LIGHT}/>
    </>
  );

  const PAGES = [
    {id:"dashboard",icon:"⊞",label:"Dashboard"},
    {id:"materias",icon:"📚",label:"Materias"},
    {id:"calificaciones",icon:"📊",label:"Calificaciones"},
    {id:"agenda",icon:"🗓",label:"Agenda"},
    {id:"asistencia",icon:"🏫",label:"Asistencia"},
    {id:"profesores",icon:"👨‍🏫",label:"Profesores"},
    {id:"horario",icon:"📅",label:"Horario"},
    {id:"estadisticas",icon:"📈",label:"Estadísticas"},
    {id:"informes",icon:"🧾",label:"Informes"},
    {id:"configuracion",icon:"⚙️",label:"Config."},
  ];
  const BOT = [
    {id:"dashboard",icon:"⊞",label:"Inicio"},
    {id:"calificaciones",icon:"📊",label:"Notas"},
    {id:"agenda",icon:"🗓",label:"Agenda"},
    {id:"informes",icon:"🧾",label:"Informes"},
    {id:"estadisticas",icon:"📈",label:"Stats"},
  ];
  const go = id => { setTab(id); setSideOpen(false); };
  const curPage = PAGES.find(p=>p.id===tab);
  const sp = {materias,calificaciones,agenda,asistencia,asistenciaMateria,trimestres,diasEspeciales,config,objetivos,enlaces,horario,profesores,upd,promedioMat,colMat,nomMat,tema};

  return (
    <div style={{fontFamily:"'DM Sans','Segoe UI',sans-serif",background:tema.bg,minHeight:"100vh"}}>
      <style>{makeCSS(tema)}</style>
      <div className={`overlay${sideOpen?" open":""}`} onClick={()=>setSideOpen(false)}/>

      {/* Sidebar */}
      <nav className={`sidebar${sideOpen?" open":""}`}>
        <div style={{padding:"0 6px 14px",borderBottom:`1.5px solid ${tema.border}`,marginBottom:6}}>
          <div style={{fontSize:16,fontWeight:800,color:tema.text,letterSpacing:"-.02em"}}>🎓 EduTrack</div>
          <div style={{fontSize:11,color:tema.text4,marginTop:1}}>{config?.alumno} · {config?.anio}</div>
        </div>
        {PAGES.map(p=>(
          <button key={p.id} className={`nav-item${tab===p.id?" active":""}`} onClick={()=>go(p.id)}>
            <span style={{fontSize:15}}>{p.icon}</span>{p.label}
          </button>
        ))}
        <div style={{marginTop:"auto",paddingTop:14,borderTop:`1.5px solid ${tema.border}`}}>
          {saving&&<div style={{display:"flex",alignItems:"center",gap:6,fontSize:11,color:"#10B981",padding:"0 6px",marginBottom:8}}><span className="saving-dot"/>Guardando...</div>}
          {/* Dark mode toggle */}
          <button className="btn btn-ghost" style={{width:"100%",fontSize:12,padding:"6px 10px",marginBottom:8,display:"flex",alignItems:"center",gap:8,justifyContent:"center"}} onClick={toggleDark}>
            {darkMode ? "☀️ Modo claro" : "🌙 Modo oscuro"}
          </button>
          <div style={{display:"flex",alignItems:"center",gap:8,padding:"0 6px",marginBottom:10}}>
            <img src={user.photoURL} alt="" style={{width:26,height:26,borderRadius:"50%"}}/>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:11,fontWeight:600,color:tema.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{user.displayName?.split(" ")[0]}</div>
              <div style={{fontSize:10,color:tema.text4}}>☁️ Sincronizado</div>
            </div>
          </div>
          <button className="btn btn-ghost" style={{width:"100%",fontSize:11,padding:"5px 8px"}} onClick={logout}>Cerrar sesión</button>
        </div>
      </nav>

      {/* Topbar mobile */}
      <header className="topbar">
        <button className="btn btn-ghost" style={{padding:"5px 9px",fontSize:17}} onClick={()=>setSideOpen(s=>!s)}>☰</button>
        <span style={{fontWeight:700,fontSize:14,color:tema.text,flex:1}}>{curPage?.icon} {curPage?.label}</span>
        {saving&&<span className="saving-dot"/>}
        <button className="btn btn-ghost" style={{padding:"5px 8px",fontSize:15}} onClick={toggleDark}>{darkMode?"☀️":"🌙"}</button>
        <img src={user.photoURL} alt="" style={{width:28,height:28,borderRadius:"50%",cursor:"pointer"}} onClick={logout}/>
      </header>

      {/* Main */}
      <main className="main-wrap">
        <div className="page-body">
          {tab==="dashboard"      && <Dashboard      {...sp} promedioGeneral={promedioGeneral}/>}
          {tab==="materias"       && <Materias        materias={materias} calificaciones={calificaciones} agenda={agenda} trimestres={trimestres} upd={v=>upd("materias",v)} promedioMat={promedioMat} colMat={colMat} nomMat={nomMat} tema={tema}/>}
          {tab==="calificaciones" && <Calificaciones  {...sp}/>}
          {tab==="agenda"         && <Agenda          {...sp}/>}
          {tab==="asistencia"     && <Asistencia      materias={materias} asistencia={asistencia} asistenciaMateria={asistenciaMateria} upd={upd} tema={tema}/>}
          {tab==="profesores"     && <Profesores      {...sp}/>}
          {tab==="horario"        && <Horario         {...sp}/>}
          {tab==="estadisticas"   && <Estadisticas    {...sp} promedioGeneral={promedioGeneral} calificaciones={calificaciones} config={config}/>}
          {tab==="informes"       && <Informes        {...sp} promedioGeneral={promedioGeneral} />}
          {tab==="configuracion"  && <Configuracion   {...sp} setData={setData} save={save} user={user} conectarCalendar={conectarCalendar}/>}
        </div>
      </main>

      {/* Botón flotante Ask EduTrack */}
      <button
        onClick={()=>setAskOpen(true)}
        style={{position:"fixed",bottom:72,right:16,zIndex:900,background:"linear-gradient(135deg,#6366F1,#8B5CF6)",color:"#fff",border:"none",borderRadius:999,padding:"10px 18px",fontSize:13,fontWeight:700,boxShadow:"0 4px 20px rgba(99,102,241,.45)",cursor:"pointer",display:"flex",alignItems:"center",gap:7,letterSpacing:"-.01em"}}>
        ✦ Ask EduTrack
      </button>

      {askOpen&&(
        <AskEduTrack
          materias={materias}
          calificaciones={calificaciones}
          agenda={agenda}
          asistencia={asistencia}
          trimestres={trimestres}
          config={config}
          promedioMat={promedioMat}
          promedioGeneral={promedioGeneral}
          nomMat={nomMat}
          upd={upd}
          onClose={()=>setAskOpen(false)}
          tema={tema}
        />
      )}

      {/* Bottom nav */}
      <nav className="bottom-nav">
        <div className="bn-inner">
          {BOT.map(p=>(
            <button key={p.id} className={`bn-item${tab===p.id?" active":""}`} onClick={()=>go(p.id)}>
              <span className="bn-icon">{p.icon}</span>{p.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// DASHBOARD
// ════════════════════════════════════════════════════════════════════════════
function Dashboard({materias,calificaciones,agenda,asistencia,promedioGeneral,promedioMat,colMat,nomMat,config,enlaces,trimestres,horario,diasEspeciales,tema:t}) {
  const mot    = MOTIVATIONS[new Date().getDay()%MOTIVATIONS.length];
  const inasT  = (asistencia||[]).reduce((acc,a)=>a.tipo==="tardanza"?acc:acc+(a.media?0.5:1),0);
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
      {/* Saludo */}
      <div style={{marginBottom:16}}>
        <div style={{fontSize:22,fontWeight:800,color:t.text,letterSpacing:"-.02em"}}>
          {saludo}, {nombre} {emojiH}
        </div>
        <div style={{fontSize:13,color:t.text3,marginTop:2,textTransform:"capitalize"}}>{fechaHoy}</div>
      </div>

      {/* Versículo */}
      <div style={{background:"linear-gradient(135deg,#F5F3FF,#EFF6FF)",border:"1.5px solid #DDD6FE",borderRadius:12,padding:"12px 16px",marginBottom:16}}>
        <div style={{fontSize:12,color:"#6D28D9",fontWeight:700,marginBottom:4,letterSpacing:".03em"}}>✝️ 1 Timoteo 4:12</div>
        <div style={{fontSize:13,color:"#4C1D95",fontStyle:"italic",lineHeight:1.6}}>
          "Y no dejes que nadie te menosprecie por ser joven. Enseña a los creyentes con tu vida: con tu palabra, con tu conducta, con amor, con fe y con integridad."
        </div>
      </div>

      {config?.motivacion&&(
        <div style={{background:t.activeNav,border:`1.5px solid ${t.border2}`,borderRadius:12,padding:"11px 14px",marginBottom:16,display:"flex",alignItems:"center",gap:10}}>
          <span style={{fontSize:18}}>✨</span>
          <span style={{fontSize:13,color:t.activeNavText,fontWeight:500,fontStyle:"italic"}}>{mot}</span>
        </div>
      )}
      {/* Tabla de fechas de trimestres */}
      {(trimestres||[]).some(tr=>tr.inicio||tr.fin)&&(
        <div className="card" style={{marginBottom:14}}>
          <div style={{fontWeight:700,fontSize:13,color:t.text,marginBottom:10}}>📅 Fechas del año</div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:6}}>
            {(trimestres||[]).map((tr,i)=>(
              <div key={i} style={{background:t.hover,borderRadius:10,padding:"8px 10px",textAlign:"center"}}>
                <div style={{fontSize:9,fontWeight:700,color:t.text4,textTransform:"uppercase",letterSpacing:".04em",marginBottom:4}}>{TRI_LBL[i]}</div>
                {tr.inicio&&<div style={{fontSize:10,color:t.text2,fontFamily:"'DM Mono',monospace"}}>{fmtFull(tr.inicio)}</div>}
                {tr.inicio&&tr.fin&&<div style={{fontSize:9,color:t.text4,margin:"2px 0"}}>→</div>}
                {tr.fin&&<div style={{fontSize:10,color:t.text2,fontFamily:"'DM Mono',monospace"}}>{fmtFull(tr.fin)}</div>}
                {tr.cerrado&&<div style={{fontSize:9,color:"#059669",fontWeight:700,marginTop:3}}>✓ Cerrado</div>}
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
          <div style={{background:"linear-gradient(135deg,#F0FDF4,#ECFDF5)",border:"1.5px solid #BBF7D0",borderRadius:12,padding:"10px 16px",marginBottom:14,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}>
            <div>
              <div style={{fontSize:11,fontWeight:700,color:"#065F46",textTransform:"uppercase",letterSpacing:".04em"}}>
                {emoji} Próximo {label}
              </div>
              <div style={{fontSize:13,fontWeight:600,color:"#0F172A",marginTop:2}}>
                {proximo.desc||label} — {fmtFull(proximo.fecha)}
              </div>
            </div>
            <div style={{textAlign:"center",flexShrink:0}}>
              <div style={{fontSize:28,fontWeight:800,fontFamily:"'DM Mono',monospace",color:"#059669",lineHeight:1}}>{diff}</div>
              <div style={{fontSize:10,color:"#059669",fontWeight:600}}>días</div>
            </div>
          </div>
        );
      })()}
      {diasParaFin !== null && (
        <div style={{
          background: diasParaFin<=7
            ? "linear-gradient(135deg,#FEF2F2,#FFF7ED)"
            : diasParaFin<=20
            ? "linear-gradient(135deg,#FFFBEB,#FEF3C7)"
            : "linear-gradient(135deg,#F0FDF4,#EFF6FF)",
          border: `1.5px solid ${diasParaFin<=7?"#FECACA":diasParaFin<=20?"#FDE68A":"#BBF7D0"}`,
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
              color: diasParaFin<=7?"#DC2626":diasParaFin<=20?"#D97706":"#059669",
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
          <div className="card" style={{marginBottom:14,background:"linear-gradient(135deg,#FEF3C7,#FFF7ED)",border:"1.5px solid #FDE68A"}}>
            <div style={{display:"flex",alignItems:"center",gap:10}}>
              <span style={{fontSize:24}}>
                {diaEsp.tipo==="vacaciones"?"🏖️":diaEsp.tipo==="festivo"?"🎉":"🗓️"}
              </span>
              <div>
                <div style={{fontWeight:700,fontSize:14,color:"#92400E"}}>
                  {diaEsp.tipo==="vacaciones"?"Vacaciones":diaEsp.tipo==="festivo"?"Día Festivo":"Feriado"}{diaEsp.desc?` — ${diaEsp.desc}`:""}
                </div>
                <div style={{fontSize:12,color:"#B45309"}}>No hay clases hoy</div>
              </div>
            </div>
            {evHoy.length>0&&(
              <div style={{marginTop:10,paddingTop:10,borderTop:"1.5px solid #FDE68A"}}>
                <div style={{fontSize:11,color:"#92400E",fontWeight:600,marginBottom:6}}>Igual hay entregas programadas:</div>
                {evHoy.map(ev=>(
                  <div key={ev.id} style={{fontSize:12,color:"#B45309",display:"flex",alignItems:"center",gap:6,marginBottom:3}}>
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
            <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:12}}>📅 Hoy — {todayN}</div>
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
                      <span key={ev.id} style={{fontSize:10,fontWeight:700,color:"#DC2626",background:"#FEE2E2",padding:"2px 8px",borderRadius:99,whiteSpace:"nowrap"}}>
                        {ev.tipo==="Evaluación"?"📝":"📋"} {ev.tipo}
                      </span>
                    ))}
                  </div>
                );
              })}
              {evHoy.filter(ev=>!bloquesHoy.some(b=>b.materiaId===ev.materiaId)).map(ev=>(
                <div key={ev.id} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderRadius:10,background:"#FEF2F2",border:"1.5px solid #FECACA"}}>
                  <span style={{fontSize:16}}>{ev.tipo==="Evaluación"?"📝":"📋"}</span>
                  <div>
                    <div style={{fontSize:12,fontWeight:700,color:"#DC2626"}}>{ev.titulo}</div>
                    <div style={{fontSize:10,color:"#EF4444"}}>{nomMat(ev.materiaId)} · {ev.tipo}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      <div className="gkpi" style={{marginBottom:16}}>
        <KPI label="Promedio General" value={promedioGeneral} color={rendC} sub="anual" big tema={t}/>
        <KPI label="Asistencia" value={`${pct}%`} color="#3B82F6" sub={`${inasT} inasist.`} tema={t}/>
        <KPI label="Tardanzas" value={tard} color="#F59E0B" sub="registradas" tema={t}/>
        <KPI label="Materias" value={(materias||[]).length} color="#8B5CF6" sub="activas" tema={t}/>
        <KPI label="Pendientes" value={(agenda||[]).filter(a=>a.estado==="Pendiente").length} color="#EF4444" sub="sin entregar" tema={t}/>
      </div>
      <div className="g2" style={{marginBottom:14}}>
        <div className="card">
          <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:12}}>📊 Promedios por Materia</div>
          {(materias||[]).map(m=>{
            const v=promedioMat(m.id);
            return (
              <div key={m.id} style={{marginBottom:8}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                  <span style={{fontSize:12,fontWeight:500,color:t.text2}}>{m.nombre}</span>
                  <span style={{fontSize:12,fontWeight:700,color:v?m.color:t.text4,fontFamily:"'DM Mono',monospace"}}>{v?v.toFixed(1):"—"}</span>
                </div>
                <div style={{height:5,background:t.hover,borderRadius:99}}>
                  <div style={{width:`${v?v/10*100:0}%`,height:"100%",borderRadius:99,background:m.color,transition:"width .4s"}}/>
                </div>
              </div>
            );
          })}
        </div>
        <div className="card">
          <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:12}}>📅 Próximas Entregas</div>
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
                <span style={{fontSize:11,fontWeight:700,color:urg?"#DC2626":t.text3,background:urg?"#FEE2E2":t.hover,padding:"3px 8px",borderRadius:99,whiteSpace:"nowrap"}}>
                  {diff===0?"Hoy":diff===1?"Mañana":`${diff}d`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="card" style={{marginBottom:14}}>
        <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:12}}>📈 Evolución Trimestral</div>
        <BarChart materias={(materias||[]).slice(0,6)} promedioMat={promedioMat} tema={t}/>
      </div>

      {/* Enlaces rápidos */}
      {(enlaces||[]).length>0&&(
        <div className="card">
          <div style={{fontWeight:700,fontSize:14,color:t.text,marginBottom:12}}>🔗 Enlaces Rápidos</div>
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

function KPI({label,value,color,sub,big,tema:t}) {
  return (
    <div className="card" style={{textAlign:"center",padding:"13px 8px"}}>
      <div style={{fontSize:10,color:t.text4,fontWeight:600,textTransform:"uppercase",letterSpacing:".05em",marginBottom:4}}>{label}</div>
      <div style={{fontSize:big?30:22,fontWeight:800,color,lineHeight:1,fontFamily:"'DM Mono',monospace"}}>{value}</div>
      {sub&&<div style={{fontSize:10,color:t.text4,marginTop:3}}>{sub}</div>}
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
                return <div key={t2} title={`${TRI_LBL[t2-1]}: ${v?v.toFixed(1):"—"}`}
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
    if (!form.nombre.trim()) return;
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
      if (valor==="PENDIENTE") return {display:"inline-block",padding:"2px 8px",borderRadius:99,fontWeight:700,fontSize:12,background:"#FFF7ED",color:"#C2410C"};
      const n=Number(valor);
      return {display:"inline-block",padding:"2px 8px",borderRadius:99,fontWeight:700,fontSize:12,
        background:n>=7?"#ECFDF5":n>=6?"#FFFBEB":"#FEF2F2",
        color:n>=7?"#065F46":n>=6?"#92400E":"#991B1B"};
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
            <div style={{fontWeight:700,fontSize:13,color:t.text,marginBottom:10}}>📊 Promedios</div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(100px,1fr))",gap:8}}>
              {[1,2,3].map(tri=>{
                const v=promedioMat(m.id,tri);
                return (
                  <div key={tri} style={{background:t.hover,borderRadius:10,padding:"10px 12px",textAlign:"center"}}>
                    <div style={{fontSize:10,color:t.text4,fontWeight:600,textTransform:"uppercase",letterSpacing:".04em",marginBottom:4}}>{TRI_LBL[tri-1]}</div>
                    <div style={{fontSize:22,fontWeight:800,fontFamily:"'DM Mono',monospace",color:v?v>=7?"#059669":v>=6?"#D97706":"#DC2626":t.text4}}>
                      {v?v.toFixed(1):"—"}
                    </div>
                  </div>
                );
              })}
              <div style={{background:m.color+"22",borderRadius:10,padding:"10px 12px",textAlign:"center",border:`1.5px solid ${m.color}44`}}>
                <div style={{fontSize:10,color:t.text4,fontWeight:600,textTransform:"uppercase",letterSpacing:".04em",marginBottom:4}}>Anual</div>
                <div style={{fontSize:22,fontWeight:800,fontFamily:"'DM Mono',monospace",color:m.color}}>
                  {promedioMat(m.id)?promedioMat(m.id).toFixed(1):"—"}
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
                    </div>
                    <span style={{fontSize:11,color:t.text4}}>{c.tipo}</span>
                  </div>
                ))}
              </div>
          }
        </div>

        {/* Evaluaciones recientes de agenda */}
        <div className="card">
          <div style={{fontWeight:700,fontSize:13,color:t.text,marginBottom:10}}>🗓 Evaluaciones en agenda</div>
          {agEvals.length===0
            ? <div style={{color:t.text4,fontSize:12,textAlign:"center",padding:"12px 0"}}>Sin evaluaciones en agenda.</div>
            : <div style={{display:"flex",flexDirection:"column",gap:8}}>
                {agEvals.map(a=>{
                  const tc=a.tipo==="Evaluación"?{bg:"#FEF2F2",c:"#DC2626"}:{bg:"#FFF7ED",c:"#C2410C"};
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
      <div className="sec-title">📚 Materias</div>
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
                  {esc==="numerica"?"🔢 Numérica":"🔤 Literal"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="lbl">Color</div>
            <div style={{display:"flex",gap:5,flexWrap:"wrap",maxWidth:240}}>
              {COLORES.map(c=>(
                <div key={c} onClick={()=>setForm(f=>({...f,color:c}))}
                  style={{width:20,height:20,borderRadius:5,background:c,cursor:"pointer",border:form.color===c?"3px solid #3B82F6":"3px solid transparent",transition:"border .1s"}}/>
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
            ℹ️ Las materias con escala literal (S, MB, B, R, I, etc.) <strong>no influyen en el promedio general</strong>.
          </div>
        )}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:10}}>
        {(materias||[]).map(m=>(
          <div key={m.id} className="card" style={{display:"flex",alignItems:"center",gap:10,padding:"11px 13px",cursor:"pointer"}}
            onClick={()=>setVistaMateria(m.id)}>
            <div style={{width:11,height:38,borderRadius:5,background:m.color,flexShrink:0}}/>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontWeight:600,fontSize:13,color:t.text}}>{m.nombre}</div>
              <div style={{fontSize:10,color:t.text4,marginTop:1}}>{m.escala==="literal"?"🔤 Literal":"🔢 Numérica"}</div>
            </div>
            <button className="btn btn-ghost" style={{padding:"4px 7px",fontSize:11}}
              onClick={e=>{e.stopPropagation();setEdit(m.id);setForm({nombre:m.nombre,color:m.color,escala:m.escala||"numerica"});}}>✏️</button>
            <button className="btn btn-danger" style={{padding:"4px 7px",fontSize:11}}
              onClick={e=>{e.stopPropagation();upd(materias.filter(x=>x.id!==m.id));}}>🗑</button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// CALIFICACIONES — con edición y fecha
// ════════════════════════════════════════════════════════════════════════════
function Calificaciones({materias,calificaciones:calsRaw,trimestres:triRaw,objetivos:objRaw,agenda:agendaRaw,upd,promedioMat,colMat,nomMat,tema:t}) {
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
  const [form,    setForm]    = useState({materiaId:"",valor:"",tipo:TIPOS_EVAL[0],desc:"",fecha:today(),detalle:"",agendaId:null});
  const [showObj, setShowObj] = useState(false);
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
    setForm({materiaId:"",valor:"",tipo:TIPOS_EVAL[0],desc:"",fecha:today()});
    setShowAdd(true);
  };

  const openEdit = (c) => {
    setEditId(c.id);
    const agItem = c.agendaId ? (agenda||[]).find(a=>a.id===c.agendaId) : null;
    setForm({materiaId:c.materiaId,valor:c.valor,tipo:c.tipo||TIPOS_EVAL[0],desc:c.desc||"",fecha:c.fecha||today(),detalle:agItem?.detalle||c.detalle||"",agendaId:c.agendaId||null});
    setShowAdd(true);
  };

  const guardar = () => {
    if (!form.materiaId||!form.valor) return;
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
      fontFamily:"'DM Mono',monospace",background:"#FFF7ED",color:"#C2410C",
    };
    if (!esNumero(valor)) return {
      // Nota en letra (S, MB, B, R, I, etc.)
      display:"inline-block",padding:"2px 9px",borderRadius:99,fontWeight:700,fontSize:12,
      fontFamily:"'DM Mono',monospace",background:"#F5F3FF",color:"#6D28D9",
    };
    const n = Number(valor);
    return {
      display:"inline-block",padding:"2px 9px",borderRadius:99,fontWeight:700,fontSize:12,
      fontFamily:"'DM Mono',monospace",
      background:n>=7?"#ECFDF5":n>=6?"#FFFBEB":"#FEF2F2",
      color:n>=7?"#065F46":n>=6?"#92400E":"#991B1B",
    };
  };


  return (
    <div>
      <div className="sec-title">📊 Calificaciones</div>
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
          <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
            onClick={()=>setShowCalc(false)}>
            <div style={{background:t.card,borderRadius:16,padding:20,maxWidth:400,width:"100%",maxHeight:"90vh",overflowY:"auto"}}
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
                <div style={{background:Number(promActual)>=6?"#ECFDF5":"#FEF2F2",
                  border:`1.5px solid ${Number(promActual)>=6?"#BBF7D0":"#FECACA"}`,
                  borderRadius:12,padding:"12px 16px",marginBottom:14,
                  display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                  <div style={{fontSize:13,color:t.text2,fontWeight:600}}>Promedio actual</div>
                  <div style={{fontSize:28,fontWeight:800,fontFamily:"'DM Mono',monospace",
                    color:Number(promActual)>=7?"#059669":Number(promActual)>=6?"#D97706":"#DC2626"}}>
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
                  <div style={{background:notaNecNum>10||notaNecNum<1?"#FEF2F2":notaNecNum<=6?"#FFFBEB":"#ECFDF5",
                    border:`1.5px solid ${notaNecNum>10||notaNecNum<1?"#FECACA":notaNecNum<=6?"#FDE68A":"#BBF7D0"}`,
                    borderRadius:12,padding:"12px 16px",textAlign:"center"}}>
                    {notaNecNum>10?(
                      <div style={{color:"#DC2626",fontWeight:600,fontSize:13}}>
                        ⚠️ No es posible llegar a {metaCalc} con {cant} evaluación/es restante/s.
                      </div>
                    ):notaNecNum<1?(
                      <div style={{color:"#059669",fontWeight:600,fontSize:13}}>
                        ✅ ¡Ya superaste el promedio de {metaCalc}! Aunque saques 1 en las restantes.
                      </div>
                    ):(
                      <>
                        <div style={{fontSize:11,color:t.text3,marginBottom:4}}>Necesitás sacar en promedio</div>
                        <div style={{fontSize:32,fontWeight:800,fontFamily:"'DM Mono',monospace",
                          color:notaNecNum>=7?"#059669":notaNecNum>=6?"#D97706":"#DC2626"}}>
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
          <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
            onClick={()=>setMatDetalle(null)}>
            <div style={{background:t.card,borderRadius:16,padding:20,maxWidth:400,width:"100%",maxHeight:"80vh",overflowY:"auto"}}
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
                      <div style={{fontSize:20,fontWeight:800,color:m.color,fontFamily:"'DM Mono',monospace"}}>{v.toFixed(1)}</div>
                    </div>
                  ):null;
                })}
                {promedioMat(matDetalle)&&(
                  <div style={{background:t.hover,border:`1.5px solid ${t.border}`,borderRadius:10,padding:"8px 14px",textAlign:"center",flex:1}}>
                    <div style={{fontSize:9,color:t.text4,marginBottom:2}}>Anual</div>
                    <div style={{fontSize:20,fontWeight:800,color:t.text,fontFamily:"'DM Mono',monospace"}}>{promedioMat(matDetalle).toFixed(1)}</div>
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
        <div style={{background:"#FEF3C7",border:"1.5px solid #FDE68A",borderRadius:12,padding:"10px 14px",marginBottom:12,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
          <div style={{fontSize:12,fontWeight:700,color:"#92400E"}}>
            🔒 TRIMESTRE CERRADO — PROMEDIO FINAL:&nbsp;
            {(materias||[]).map(m=>trI.promedios?.[m.id]&&<span key={m.id} style={{marginRight:8}}>{m.nombre.substring(0,7)}: <strong>{trI.promedios[m.id]}</strong></span>)}
          </div>
          <button className="btn btn-ghost" style={{fontSize:12}} onClick={abrir}>🔓 Reabrir</button>
        </div>
      )}

      <div className="gcals">
        <div>
          {/* Toolbar */}
          <div style={{display:"flex",gap:8,marginBottom:10,flexWrap:"wrap",alignItems:"center"}}>
            <select className="inp" style={{flex:1,minWidth:120}} value={ms} onChange={e=>setMs(e.target.value)}>
              <option value="all">Todas las materias</option>
              {(materias||[]).map(m=><option key={m.id} value={m.id}>{m.nombre}</option>)}
            </select>
            <select className="inp" style={{flex:1,minWidth:120}} value={orden} onChange={e=>setOrden(e.target.value)}>
              <option value="fecha_desc">📅 Más reciente</option>
              <option value="fecha_asc">📅 Más antigua</option>
              <option value="nota_desc">⬆️ Mayor nota</option>
              <option value="nota_asc">⬇️ Menor nota</option>
            </select>
            {!cerrado&&tri>0&&<button className="btn btn-primary" onClick={openAdd}>+ Nota</button>}
            {tri>0&&<button className="btn" style={{background:"#F5F3FF",color:"#6D28D9",border:"1.5px solid #DDD6FE"}} onClick={abrirObjetivos}>🎯 Objetivos</button>}
            {!cerrado&&tri>0&&<button className="btn" style={{background:"#F0FDF4",color:"#166534",border:"1.5px solid #BBF7D0"}} onClick={cerrar}>🔒 Cerrar</button>}
            <button className="btn btn-ghost" onClick={()=>setShowCalc(true)}>🧮 Calculadora</button>
            <button className="btn btn-ghost" onClick={()=>{
              const prom = (materias||[]).map(m=>({m,v:promedioMat(m.id,tri)}));
              const rows = calificaciones.filter(c=>c.trimestre===tri).map(c=>`
                <tr><td>${nomMat(c.materiaId)}</td><td>${c.fecha?fmtFull(c.fecha):"—"}</td><td>${c.tipo||"—"}</td><td>${c.desc||"—"}</td>
                <td style="font-weight:700;color:${c.valor==="PENDIENTE"?"#C2410C":!isNaN(Number(c.valor))&&Number(c.valor)>=7?"#065F46":"#991B1B"}">${c.valor}</td></tr>
              `).join("");
              const w = window.open("","_blank");
              w.document.write(`<!DOCTYPE html><html><head><title>EduTrack — ${TRI_LBL[tri-1]}</title>
                <style>body{font-family:sans-serif;padding:32px;color:#0F172A}h1{font-size:20px;margin-bottom:4px}h2{font-size:14px;color:#64748B;font-weight:400;margin-bottom:24px}
                table{width:100%;border-collapse:collapse;margin-bottom:24px}th{text-align:left;font-size:11px;color:#94A3B8;text-transform:uppercase;padding:6px 10px;border-bottom:2px solid #F1F5F9}
                td{padding:8px 10px;font-size:13px;border-bottom:1px solid #F8FAFC}.promedios{display:flex;gap:16px;flex-wrap:wrap;margin-bottom:24px}
                .prom-card{border:1.5px solid #E2E8F0;border-radius:10px;padding:10px 16px;text-align:center}.prom-nombre{font-size:11px;color:#64748B}.prom-val{font-size:22px;font-weight:800;color:#0F172A}</style></head>
                <body><h1>📊 EduTrack — ${TRI_LBL[tri-1]}</h1><h2>${config?.alumno} · ${config?.nombre} · ${config?.anio}</h2>
                <div class="promedios">${prom.filter(x=>x.v!==null).map(x=>`<div class="prom-card"><div class="prom-nombre">${x.m.nombre}</div><div class="prom-val">${x.v.toFixed(1)}</div></div>`).join("")}</div>
                <table><thead><tr><th>Materia</th><th>Fecha</th><th>Tipo</th><th>Descripción</th><th>Nota</th></tr></thead><tbody>${rows}</tbody></table>
                <p style="font-size:11px;color:#94A3B8">Generado por EduTrack · ${new Date().toLocaleDateString("es-AR")}</p>
                <script>window.onload=function(){window.print();}<\/script>
                </body></html>`);
              w.document.close();
            }}>🖨️ Imprimir / PDF</button>
          </div>

          {/* MODAL nueva/editar nota */}
          {showAdd&&!cerrado&&(
            <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
              onClick={()=>{setShowAdd(false);setEditId(null);}}>
              <div style={{background:t.card,borderRadius:16,padding:20,maxWidth:420,width:"100%",maxHeight:"90vh",overflowY:"auto"}}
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
                      {form.agendaId&&<span style={{fontSize:10,color:"#3B82F6",fontWeight:500,marginLeft:6}}>· sincronizado con agenda</span>}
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
                </div>
                <div style={{display:"flex",gap:8,marginTop:14}}>
                  <button className="btn btn-primary" style={{flex:1}} onClick={guardar}>{editId?"Guardar cambios":"Agregar nota"}</button>
                  <button className="btn btn-ghost" onClick={()=>{setShowAdd(false);setEditId(null);}}>Cancelar</button>
                </div>
              </div>
            </div>
          )}

          {/* Form objetivos */}
          {showObj&&(
            <div className="card" style={{marginBottom:10,border:`1.5px solid #DDD6FE`}}>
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

          {/* Tabla */}
          <div className="card">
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
                              <span style={{fontSize:10,color:"#3B82F6",fontWeight:600}}>ℹ️ Ver temas evaluados</span>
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
                            <button className="btn btn-ghost" style={{padding:"3px 6px",fontSize:11}} onClick={()=>openEdit(c)}>✏️</button>
                            <button className="btn btn-danger" style={{padding:"3px 6px",fontSize:11}} onClick={()=>upd("calificaciones",calificaciones.filter(x=>x.id!==c.id))}>🗑</button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Métricas */}
          {(()=>{
            const total      = filt.length;
            const pendientes = filt.filter(c=>c.valor==="PENDIENTE").length;
            const numericas  = filt.filter(c=>c.valor!=="PENDIENTE"&&!isNaN(Number(c.valor))&&c.valor?.trim()!=="");
            const aprobados  = numericas.filter(c=>Number(c.valor)>=6).length;
            const desaprob   = numericas.filter(c=>Number(c.valor)<6).length;
            const literales  = filt.filter(c=>c.valor!=="PENDIENTE"&&isNaN(Number(c.valor))).length;
            const promFilt   = numericas.length
              ? (numericas.reduce((a,c)=>a+Number(c.valor),0)/numericas.length).toFixed(2)
              : null;
            const contexto   = [
              ms!=="all" ? nomMat(ms) : null,
              tri>0 ? TRI_LBL[tri-1] : "Todos los trimestres",
            ].filter(Boolean).join(" · ");
            return (
              <div className="card" style={{marginTop:10}}>
                <div style={{fontWeight:700,fontSize:12,marginBottom:10,color:t.text,display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:6}}>
                  <span>📊 Métricas</span>
                  <span style={{fontSize:10,color:t.text4,fontWeight:400}}>{contexto}</span>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(90px,1fr))",gap:8}}>
                  {[
                    {label:"Total",     value:total,      color:t.text},
                    {label:"Aprobados", value:aprobados,  color:"#059669"},
                    {label:"Desaprob.", value:desaprob,   color:"#DC2626"},
                    {label:"Pendientes",value:pendientes, color:"#C2410C"},
                    ...(literales>0?[{label:"Literales",value:literales,color:"#6D28D9"}]:[]),
                    ...(promFilt?[{label:"Promedio",value:promFilt,color:t.text,mono:true}]:[]),
                  ].map(m2=>(
                    <div key={m2.label} style={{background:t.hover,borderRadius:10,padding:"8px 10px",textAlign:"center"}}>
                      <div style={{fontSize:9,color:t.text4,fontWeight:600,textTransform:"uppercase",letterSpacing:".04em",marginBottom:3}}>{m2.label}</div>
                      <div style={{fontSize:20,fontWeight:800,color:m2.color,fontFamily:m2.mono?"'DM Mono',monospace":undefined,lineHeight:1}}>{m2.value}</div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
          <div className="card" style={{marginTop:10}}>
            <div style={{fontWeight:700,fontSize:12,marginBottom:10,color:t.text}}>Promedios vs Objetivos — {TRI_LBL[tri-1]}</div>
            <div style={{display:"flex",flexDirection:"column",gap:10}}>
              {(materias||[]).map(m=>{
                const v   = promedioMat(m.id,tri);
                const obj = getObj(m.id);
                const pct = v ? Math.min(100, v/10*100) : 0;
                const objPct = obj ? Math.min(100, obj/10*100) : null;
                const alcanzado = v && obj && v >= obj;
                return (
                  <div key={m.id}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:3,alignItems:"center"}}>
                      <div style={{display:"flex",alignItems:"center",gap:6}}>
                        <div style={{width:8,height:8,borderRadius:"50%",background:m.color,flexShrink:0}}/>
                        <span style={{fontSize:12,fontWeight:500,color:t.text2}}>{m.nombre}</span>
                      </div>
                      <div style={{display:"flex",alignItems:"center",gap:8}}>
                        {obj&&(
                          <span style={{fontSize:10,color:alcanzado?"#059669":"#6D28D9",fontWeight:600}}>
                            {alcanzado?"✅":"🎯"} obj: {obj}
                          </span>
                        )}
                        <span style={{fontSize:12,fontWeight:700,color:v?m.color:t.text4,fontFamily:"'DM Mono',monospace"}}>
                          {v?v.toFixed(1):"—"}
                        </span>
                      </div>
                    </div>
                    <div style={{height:7,background:t.hover,borderRadius:99,position:"relative",overflow:"visible"}}>
                      {/* Barra de promedio actual */}
                      <div style={{width:`${pct}%`,height:"100%",borderRadius:99,
                        background:v&&obj?(v>=obj?"#10B981":v>=obj*0.85?"#F59E0B":"#EF4444"):m.color,
                        transition:"width .4s"}}/>
                      {/* Línea de objetivo */}
                      {objPct&&(
                        <div style={{position:"absolute",top:-3,left:`${objPct}%`,width:2,height:13,
                          background:"#6D28D9",borderRadius:1,transform:"translateX(-50%)"}}/>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{marginTop:8,display:"flex",gap:14,fontSize:10,color:t.text4}}>
              <span>▌ Promedio actual</span>
              <span style={{color:"#6D28D9"}}>▌ Objetivo</span>
              <span style={{color:"#10B981"}}>Verde = alcanzado</span>
              <span style={{color:"#F59E0B"}}>Amarillo = cerca</span>
              <span style={{color:"#EF4444"}}>Rojo = lejos</span>
            </div>
          </div>
        </div>

        {/* Distribución */}
        <div className="card" style={{height:"fit-content"}}>
          <div style={{fontWeight:700,fontSize:13,marginBottom:12,color:t.text}}>Distribución</div>
          {[10,9,8,7,6,5,4,3,2,1].map(n=>(
            <div key={n} style={{display:"flex",alignItems:"center",gap:6,marginBottom:5}}>
              <span style={{width:14,textAlign:"right",fontSize:11,fontWeight:700,color:t.text2,fontFamily:"'DM Mono',monospace"}}>{n}</span>
              <div style={{flex:1,height:16,background:t.hover,borderRadius:4,overflow:"hidden"}}>
                <div style={{height:"100%",width:`${dist[n]/maxD*100}%`,borderRadius:4,
                  background:n>=7?"#10B981":n===6?"#F59E0B":"#EF4444",transition:"width .4s"}}/>
              </div>
              <span style={{width:12,fontSize:10,color:t.text4}}>{dist[n]}</span>
            </div>
          ))}
        </div>
      </div>


      {/* Modal detalle ítem de agenda */}
      {agendaModal&&(()=>{
        const a = agendaModal;
        const tc = a.tipo==="Evaluación"?{bg:"#FEF2F2",c:"#DC2626"}:a.tipo==="TP"?{bg:"#FFF7ED",c:"#C2410C"}:{bg:"#F0FDF4",c:"#166534"};
        return (
          <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
            onClick={()=>setAgendaModal(null)}>
            <div style={{background:t.card,borderRadius:16,padding:20,maxWidth:420,width:"100%",maxHeight:"85vh",overflowY:"auto"}}
              onClick={e=>e.stopPropagation()}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
                <span style={{fontSize:13,fontWeight:700,padding:"3px 10px",borderRadius:99,background:tc.bg,color:tc.c}}>{a.tipo}</span>
                <button onClick={()=>setAgendaModal(null)} style={{background:"none",border:"none",fontSize:18,color:t.text4,cursor:"pointer"}}>✕</button>
              </div>
              <div style={{fontWeight:700,fontSize:16,color:t.text,marginBottom:6}}>{a.titulo}</div>
              <div style={{fontSize:12,color:t.text3,marginBottom:10,display:"flex",gap:12,flexWrap:"wrap"}}>
                {a.fecha&&<span>📅 {fmtFull(a.fecha)}</span>}
                <span style={{color:colMat(a.materiaId),fontWeight:600}}>● {nomMat(a.materiaId)}</span>
                {a.estado&&<span style={{color:a.estado==="Completado"?"#059669":"#C2410C",fontWeight:600}}>{a.estado==="Completado"?"✅":"⏳"} {a.estado}</span>}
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
  const [form,    setForm]    = useState({materiaId:"",fecha:today(),tipo:"Tarea",titulo:"",tipoEval:TIPOS_EVAL[0],estado:"Pendiente",detalle:"",links:[]});
  const [mes,     setMes]     = useState(()=>today().substring(0,7));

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
    setEditId(null);
    setForm({materiaId:"",fecha:today(),tipo:"Tarea",titulo:"",tipoEval:TIPOS_EVAL[0],estado:"Pendiente",detalle:"",links:[]});
    setShowAdd(true);
  };

  const openEdit = (a) => {
    setEditId(a.id);
    setForm({materiaId:a.materiaId,fecha:a.fecha,tipo:a.tipo,titulo:a.titulo,tipoEval:a.tipoEval||TIPOS_EVAL[0],estado:a.estado,detalle:a.detalle||"",links:a.links||(a.link?[{nombre:"Link",url:a.link}]:[])});
    setShowAdd(true);
  };

  const saveItem = async () => {
    if (!form.materiaId||!form.titulo.trim()||!form.fecha) return;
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
      // Crear en Google Calendar y guardar el gcalId
      const gcalId = await gcalCreate({...form, id}, matNombre);
      upd("agenda",[...agenda,{id,...form, gcalId: gcalId||null}]);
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
  const mesDate  = new Date(mes+"-01");
  const diasMes  = new Date(mesDate.getFullYear(),mesDate.getMonth()+1,0).getDate();
  // FIX: primer día correcto para Argentina
  const primerDia = diaSemana(mes+"-01");
  const navMes = n => { const d=new Date(mes+"-01"); d.setMonth(d.getMonth()+n); setMes(d.toISOString().substring(0,7)); };

  return (
    <div>
      <div className="sec-title">🗓 Agenda</div>
      <div className="sec-sub">Evaluaciones y tareas. Las evaluaciones se sincronizan con Calificaciones.</div>

      {/* Modal cargar nota desde agenda */}
      {cargarNota&&(()=>{
        const a = cargarNota;
        const mat = (materias||[]).find(m=>m.id===a.materiaId);
        const esLiteral = mat?.escala==="literal";
        const LETRAS = ["S","MB","B","R","I"];
        const guardarNota = () => {
          if (!notaVal) return;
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
              c.id===calVinc.id ? {...c, valor:notaVal, desc:notaDesc, tipo:a.tipoEval||c.tipo} : c
            ));
          } else {
            upd("calificaciones",[...calificaciones,{
              id:uid(), materiaId:a.materiaId,
              trimestre:calcTri(a.fecha),
              valor:notaVal, tipo:a.tipoEval||"Evaluación",
              desc:notaDesc, fecha:a.fecha, agendaId:a.id
            }]);
          }
          upd("agenda", agenda.map(x=>x.id===a.id?{...x,estado:"Evaluado"}:x));
          setCargarNota(null);
          setNotaVal("");
          setNotaDesc("");
        };
        return (
          <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.55)",zIndex:1000,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
            onClick={()=>setCargarNota(null)}>
            <div style={{background:t.card,borderRadius:16,padding:20,maxWidth:380,width:"100%"}}
              onClick={e=>e.stopPropagation()}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
                <div style={{fontWeight:700,fontSize:15,color:t.text}}>📝 Cargar nota</div>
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
              <button className="btn btn-primary" style={{width:"100%"}} onClick={guardarNota}>
                Guardar nota
              </button>
            </div>
          </div>
        );
      })()}

      {infoItem&&(()=>{
        const a = infoItem;
        const tc = a.tipo==="Evaluación"?{bg:"#FEF2F2",c:"#DC2626"}:a.tipo==="TP"?{bg:"#FFF7ED",c:"#C2410C"}:{bg:"#F0FDF4",c:"#166634"};
        return (
          <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
            onClick={()=>setInfoItem(null)}>
            <div style={{background:t.card,borderRadius:16,padding:20,maxWidth:420,width:"100%",maxHeight:"80vh",overflowY:"auto"}}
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
                <span style={{fontSize:11,background:a.estado==="Pendiente"?"#FFF7ED":a.estado==="Evaluado"?"#ECFDF5":"#EFF6FF",
                  color:a.estado==="Pendiente"?"#C2410C":a.estado==="Evaluado"?"#065F46":"#1D4ED8",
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
                    <div style={{fontSize:11,fontWeight:600,color:t.text3,marginBottom:6,textTransform:"uppercase",letterSpacing:".05em"}}>🔗 Links</div>
                    <div style={{display:"flex",flexDirection:"column",gap:6}}>
                      {links.map((l,i)=>(
                        <a key={i} href={l.url} target="_blank" rel="noopener noreferrer"
                          style={{display:"flex",alignItems:"center",gap:8,background:t.hover,borderRadius:8,padding:"8px 12px",textDecoration:"none"}}>
                          <span style={{fontSize:16}}>🔗</span>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{fontWeight:600,fontSize:12,color:"#3B82F6"}}>{l.nombre||"Link"}</div>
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
                <button className="btn btn-ghost" style={{flex:1}} onClick={()=>{setInfoItem(null);openEdit(a);}}>✏️ Editar</button>
                <button className="btn btn-danger" style={{flex:1}} onClick={()=>{setInfoItem(null);del(a.id);}}>🗑 Eliminar</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal cargar nota — manejado en Agenda */}

      <div style={{display:"flex",gap:8,marginBottom:16,flexWrap:"wrap",alignItems:"center"}}>
        <button className={`btn ${vista==="lista"?"btn-primary":"btn-ghost"}`} onClick={()=>setVista("lista")}>Lista</button>
        <button className={`btn ${vista==="calendario"?"btn-primary":"btn-ghost"}`} onClick={()=>setVista("calendario")}>Calendario</button>
        <button className="btn btn-primary" style={{marginLeft:"auto"}} onClick={openAdd}>+ Agregar</button>
      </div>

      {showAdd&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center",padding:16}}
          onClick={()=>{setShowAdd(false);setEditId(null);}}>
          <div style={{background:t.card,borderRadius:16,padding:20,maxWidth:480,width:"100%",maxHeight:"90vh",overflowY:"auto"}}
            onClick={e=>e.stopPropagation()}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
              <div style={{fontWeight:700,fontSize:15,color:t.text}}>{editId?"✏️ Editar":"➕ Nueva"} tarea / evaluación</div>
              <button onClick={()=>{setShowAdd(false);setEditId(null);}} style={{background:"none",border:"none",fontSize:18,color:t.text4,cursor:"pointer"}}>✕</button>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
              <div><div className="lbl">Materia</div>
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
                <input className="inp" value={form.titulo} onChange={e=>setForm(f=>({...f,titulo:e.target.value}))} placeholder="Ej: Parcial cap. 4-6"/>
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
                  <div className="lbl" style={{marginBottom:0}}>🔗 Links (opcional)</div>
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
              <div className="info-box" style={{marginTop:10}}>ℹ️ Se creará automáticamente como <strong>PENDIENTE</strong> en Calificaciones.</div>
            )}
            <div style={{display:"flex",gap:8,marginTop:14}}>
              <button className="btn btn-primary" style={{flex:1}} onClick={saveItem}>{editId?"Guardar cambios":"Agregar"}</button>
              <button className="btn btn-ghost" onClick={()=>{setShowAdd(false);setEditId(null);}}>Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {vista==="lista"&&(
        <div>
          <div className="card" style={{marginBottom:10}}>
            <div className="tscroll">
              <table>
                <thead><tr>
                  <th>Fecha</th><th className="hm">Materia</th><th>Tipo</th>
                  <th>Título / Detalle</th><th>Estado</th><th></th>
                </tr></thead>
                <tbody>
                  {activos.length===0&&<tr><td colSpan={6} style={{textAlign:"center",color:t.text4,padding:18}}>Sin items activos 🎉</td></tr>}
                  {activos.map(a=>{
                    const tc=a.tipo==="Evaluación"?{bg:"#FEF2F2",c:"#DC2626"}:a.tipo==="TP"?{bg:"#FFF7ED",c:"#C2410C"}:{bg:"#F0FDF4",c:"#166634"};
                    const hoyStr = today();
                    const manStr = manana();
                    const esHoy  = a.fecha === hoyStr;
                    const esMana = a.fecha === manStr;
                    const urg = esHoy || esMana;
                    // Opciones de estado según tipo
                    const opEstado = a.tipo==="Tarea"
                      ? ["Pendiente","Completado"]
                      : ["Pendiente","Entregado","Evaluado"];
                    return (
                      <tr key={a.id}>
                        <td style={{fontFamily:"'DM Mono',monospace",fontSize:11,whiteSpace:"nowrap",color:urg?"#DC2626":t.text2,fontWeight:urg?700:400}}>
                          {fmtFull(a.fecha)}
                          {esHoy&&<span style={{display:"block",fontSize:9,color:"#DC2626"}}>¡Hoy!</span>}
                          {esMana&&<span style={{display:"block",fontSize:9,color:"#DC2626"}}>¡Mañana!</span>}
                        </td>
                        <td className="hm">
                          <span style={{display:"flex",alignItems:"center",gap:5}}>
                            <div style={{width:6,height:6,borderRadius:"50%",background:colMat(a.materiaId),flexShrink:0}}/>
                            <span style={{whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",maxWidth:75,color:t.text2}}>{nomMat(a.materiaId)}</span>
                          </span>
                        </td>
                        <td><span className="badge" style={{background:tc.bg,color:tc.c}}>{a.tipo}</span></td>
                        <td>
                          <div style={{display:"flex",alignItems:"center",gap:5,marginBottom:2}}>
                            <div style={{width:6,height:6,borderRadius:"50%",background:colMat(a.materiaId),flexShrink:0}}/>
                            <span style={{fontSize:10,color:t.text3,fontWeight:600}}>{nomMat(a.materiaId)}</span>
                            {(a.links?.length>0||a.link)&&<span style={{fontSize:9,color:"#3B82F6",background:"#EFF6FF",padding:"1px 5px",borderRadius:99,fontWeight:600}}>🔗</span>}
                          </div>
                          <div style={{color:t.text2,fontWeight:500,fontSize:12}}>{a.titulo}</div>
                          {a.detalle&&<div style={{fontSize:11,color:t.text3,marginTop:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",maxWidth:180}}>{a.detalle}</div>}
                        </td>
                        <td>
                          <select className="inp" style={{padding:"3px 5px",fontSize:11,width:100}} value={a.estado} onChange={e=>updE(a.id,e.target.value)}>
                            {opEstado.map(op=><option key={op}>{op}</option>)}
                          </select>
                        </td>
                        <td>
                          <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                            {(a.tipo==="Evaluación"||a.tipo==="TP")&&a.estado==="Pendiente"&&calificaciones.some(c=>c.agendaId===a.id)&&(
                              <button className="btn" style={{padding:"3px 7px",fontSize:10,background:"#F0FDF4",color:"#166534",border:"1.5px solid #BBF7D0",whiteSpace:"nowrap"}}
                                onClick={()=>setCargarNota({agendaId:a.id,materiaId:a.materiaId,titulo:a.titulo,fecha:a.fecha,tipoEval:a.tipoEval})}>
                                📝 Nota
                              </button>
                            )}
                            <button className="btn btn-ghost" style={{padding:"3px 6px",fontSize:11}} onClick={()=>setInfoItem(a)}>ℹ️</button>
                            <button className="btn btn-ghost" style={{padding:"3px 6px",fontSize:11}} onClick={()=>openEdit(a)}>✏️</button>
                            <button className="btn btn-danger" style={{padding:"3px 6px",fontSize:11}} onClick={()=>del(a.id)}>🗑</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Archivados */}
          {archivados.length>0&&(
            <div className="card">
              <button style={{width:"100%",background:"none",border:"none",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"space-between",padding:0}}
                onClick={()=>setShowArchivados(s=>!s)}>
                <div style={{display:"flex",alignItems:"center",gap:8}}>
                  <span style={{fontSize:14}}>📦</span>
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
                          const tc=a.tipo==="Evaluación"?{bg:"#FEF2F2",c:"#DC2626"}:a.tipo==="TP"?{bg:"#FFF7ED",c:"#C2410C"}:{bg:"#F0FDF4",c:"#166634"};
                          return (
                            <tr key={a.id} style={{opacity:0.6}}>
                              <td style={{fontFamily:"'DM Mono',monospace",fontSize:11,whiteSpace:"nowrap",color:t.text3}}>{fmtFull(a.fecha)}</td>
                              <td><span className="badge" style={{background:tc.bg,color:tc.c}}>{a.tipo}</span></td>
                              <td>
                                <div style={{color:t.text3,fontSize:11,fontWeight:600}}>{nomMat(a.materiaId)}</div>
                                <div style={{color:t.text3,fontSize:12}}>{a.titulo}</div>
                              </td>
                              <td><span style={{fontSize:11,color:t.text4,background:t.hover,padding:"2px 8px",borderRadius:99}}>{a.estado}</span></td>
                              <td><button className="btn btn-danger" style={{padding:"3px 6px",fontSize:11}} onClick={()=>del(a.id)}>🗑</button></td>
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
      )}

      {vista==="calendario"&&(
        <div className="card">
          <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:12}}>
            <button className="btn btn-ghost" style={{padding:"4px 9px"}} onClick={()=>navMes(-1)}>←</button>
            <span style={{flex:1,textAlign:"center",fontWeight:700,fontSize:13,textTransform:"capitalize",color:t.text}}>
              {mesDate.toLocaleDateString("es-AR",{month:"long",year:"numeric"})}
            </span>
            <button className="btn btn-ghost" style={{padding:"4px 9px"}} onClick={()=>navMes(1)}>→</button>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:3}}>
            {["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map(d=>(
              <div key={d} style={{textAlign:"center",fontSize:9,fontWeight:700,color:t.text4,padding:"3px 0"}}>{d}</div>
            ))}
            {Array(primerDia).fill(null).map((_,i)=><div key={"e"+i}/>)}
            {Array(diasMes).fill(null).map((_,i)=>{
              const dia=i+1;
              const fs=`${mes}-${String(dia).padStart(2,"0")}`;
              const evs=agenda.filter(a=>a.fecha===fs);
              const esp=diasEspeciales.find(d=>d.fecha===fs);
              const isT=fs===today();
              // FIX: detectar fin de semana correctamente
              const dow=diaSemana(fs); // 0=lun,...,5=sab,6=dom
              const esFinDeSemana = dow>=5;
              return (
                <div key={dia} style={{
                  minHeight:44,borderRadius:7,
                  background:esp?"#FEF3C7":isT?t.activeNav:esFinDeSemana?t.hover:t.card,
                  border:isT?`1.5px solid #3B82F6`:`1.5px solid ${t.border}`,
                  padding:2,opacity:esFinDeSemana?0.6:1,
                }}>
                  <div style={{fontSize:10,fontWeight:isT?700:400,color:isT?"#3B82F6":esFinDeSemana?t.text4:t.text,marginBottom:1}}>{dia}</div>
                  {esp&&<div style={{fontSize:8,color:"#92400E",background:"#FDE68A",borderRadius:2,padding:"1px 2px",overflow:"hidden",whiteSpace:"nowrap",textOverflow:"ellipsis"}}>{esp.desc||esp.tipo}</div>}
                  {evs.slice(0,2).map(ev=>(
                    <div key={ev.id} style={{fontSize:8,color:"#fff",background:colMat(ev.materiaId),borderRadius:2,padding:"1px 2px",marginBottom:1,overflow:"hidden",whiteSpace:"nowrap",textOverflow:"ellipsis"}}>{ev.titulo.substring(0,9)}</div>
                  ))}
                  {evs.length>2&&<div style={{fontSize:8,color:t.text4}}>+{evs.length-2}</div>}
                </div>
              );
            })}
          </div>
        </div>
      )}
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
  const calcTotal = (arr) => arr.reduce((acc,a) => {
    if (a.tipo==="tardanza") return acc;
    if (a.valor !== undefined) return acc + Number(a.valor);
    return acc + (a.media ? 0.5 : 1);
  }, 0);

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
    if (!formMat.materiaId) return;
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
      <div className="sec-title">🏫 Asistencia</div>
      <div className="sec-sub">Registro general con soporte de medias y registro por materia.</div>

      {/* Tabs */}
      <div style={{display:"flex",gap:8,marginBottom:14}}>
        <button className={`btn ${seccion==="general"?"btn-primary":"btn-ghost"}`} onClick={()=>setSeccion("general")}>📋 General</button>
        <button className={`btn ${seccion==="materia"?"btn-primary":"btn-ghost"}`} onClick={()=>setSeccion("materia")}>📚 Por Materia</button>
      </div>

      {seccion==="general"&&(<>
        {/* KPIs */}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(130px,1fr))",gap:10,marginBottom:14}}>
          <KPI label="Asistencia" value={`${pct}%`} color={alerta?"#EF4444":"#10B981"} sub={`${total} inasist.`} big tema={t}/>
          <KPI label="Just." value={inasJ} color="#3B82F6" sub={inasJm?`+ ${inasJm} medias`:""} tema={t}/>
          <KPI label="Injust." value={inasI} color="#EF4444" sub={inasIm?`+ ${inasIm} medias`:""} tema={t}/>
          <KPI label="Tardanzas" value={tard} color="#F59E0B" tema={t}/>
          <KPI label="Total" value={total} color={alerta?"#EF4444":"#334155"} sub="equiv. enteras" tema={t}/>
        </div>

        {alerta&&<div style={{background:"#FEE2E2",border:"1.5px solid #FECACA",borderRadius:12,padding:"10px 14px",marginBottom:12,fontSize:13,color:"#DC2626",fontWeight:600}}>
          ⚠️ ¡Atención! Tenés {total} inasistencias. Te acercás al límite.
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
            <button className="btn btn-primary" style={{width:"100%"}} onClick={registrar}>Registrar</button>
          </div>

          <div className="card">
            <div className="tscroll">
              <table>
                <thead><tr><th>Fecha</th><th>Tipo</th><th className="hm">Obs.</th><th/></tr></thead>
                <tbody>
                  {asistencia.length===0&&<tr><td colSpan={4} style={{textAlign:"center",color:t.text4,padding:18}}>Sin registros.</td></tr>}
                  {[...asistencia].sort((a,b)=>b.fecha.localeCompare(a.fecha)).map(a=>{
                    const cfg=a.tipo==="inasistencia_j"?{l:"Just.",bg:"#EFF6FF",c:"#2563EB"}
                      :a.tipo==="inasistencia_i"?{l:"Injust.",bg:"#FEF2F2",c:"#DC2626"}
                      :{l:"Tardanza",bg:"#FFFBEB",c:"#D97706"};
                    return (
                      <tr key={a.id}>
                        <td style={{fontFamily:"'DM Mono',monospace",fontSize:11,whiteSpace:"nowrap",color:t.text2}}>{fmtFull(a.fecha)}</td>
                        <td>
                          <span className="badge" style={{background:cfg.bg,color:cfg.c}}>{cfg.l}</span>
                          {(()=>{const v=a.valor!==undefined?Number(a.valor):a.media?0.5:1; return v!==1?<span style={{marginLeft:4,fontSize:10,background:"#F5F3FF",color:"#6D28D9",padding:"1px 6px",borderRadius:99,fontWeight:600,fontFamily:"'DM Mono',monospace"}}>{v}</span>:null;})()}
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
              <div key={m.id} className="card" style={{border:superado?"1.5px solid #FECACA":cerca?"1.5px solid #FDE68A":`1.5px solid ${t.border}`}}>
                <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:6}}>
                  <div style={{width:8,height:8,borderRadius:"50%",background:m.color}}/>
                  <span style={{fontWeight:600,fontSize:13,color:t.text}}>{m.nombre}</span>
                </div>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end"}}>
                  <div>
                    <div style={{fontSize:26,fontWeight:800,fontFamily:"'DM Mono',monospace",color:superado?"#DC2626":cerca?"#D97706":t.text,lineHeight:1}}>{tot}</div>
                    <div style={{fontSize:10,color:t.text4}}>faltas{matLim?` / ${matLim} máx`:""}</div>
                  </div>
                  {matLim&&(
                    <div style={{height:40,width:40,borderRadius:"50%",border:`3px solid ${superado?"#EF4444":cerca?"#F59E0B":"#10B981"}`,
                      display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:700,
                      color:superado?"#DC2626":cerca?"#D97706":"#059669"}}>
                      {Math.round(tot/matLim*100)}%
                    </div>
                  )}
                </div>
                {superado&&<div style={{fontSize:11,color:"#DC2626",fontWeight:600,marginTop:4}}>⚠️ ¡Límite superado!</div>}
              </div>
            ) : null;
          }).filter(Boolean)}
        </div>

        {/* Configurar límites por materia */}
        <div className="card" style={{marginBottom:14}}>
          <div style={{fontWeight:700,fontSize:13,marginBottom:10,color:t.text}}>⚙️ Límite de faltas por materia</div>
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
            <button className="btn btn-primary" style={{width:"100%"}} onClick={registrarMat}>Registrar</button>
          </div>

          <div className="card">
            <div style={{fontWeight:600,fontSize:13,marginBottom:10,color:t.text}}>Historial por materia</div>
            <div className="tscroll">
              <table>
                <thead><tr><th>Fecha</th><th>Materia</th><th>Tipo</th><th/></tr></thead>
                <tbody>
                  {asistenciaMateria.length===0&&<tr><td colSpan={4} style={{textAlign:"center",color:t.text4,padding:18}}>Sin registros.</td></tr>}
                  {[...asistenciaMateria].sort((a,b)=>b.fecha.localeCompare(a.fecha)).map(a=>{
                    const cfg=a.tipo==="inasistencia_j"?{l:"Just.",bg:"#EFF6FF",c:"#2563EB"}:{l:"Injust.",bg:"#FEF2F2",c:"#DC2626"};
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
function Profesores({materias,profesores:profesoresRaw,upd,colMat,nomMat,tema:t}) {
  const profesores = profesoresRaw || [];
  const [form,setForm]=useState({materiaId:"",nombre:"",email:"",obs:"",estilo:""});
  const [edit,setEdit]=useState(null);
  const save=()=>{
    if (!form.materiaId||!form.nombre.trim()) return;
    if (edit) upd("profesores",profesores.map(p=>p.id===edit?{...p,...form}:p));
    else upd("profesores",[...profesores,{id:uid(),...form}]);
    setForm({materiaId:"",nombre:"",email:"",obs:"",estilo:""}); setEdit(null);
  };
  return (
    <div>
      <div className="sec-title">👨‍🏫 Profesores</div>
      <div className="sec-sub">Información de tus docentes.</div>
      <div className="card" style={{marginBottom:12}}>
        <div style={{fontWeight:600,fontSize:13,marginBottom:8,color:t.text}}>{edit?"Editar":"Agregar"} profesor</div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
          <div><div className="lbl">Materia</div>
            <select className="inp" value={form.materiaId} onChange={e=>setForm(f=>({...f,materiaId:e.target.value}))}>
              <option value="">Seleccioná...</option>
              {(materias||[]).map(m=><option key={m.id} value={m.id}>{m.nombre}</option>)}
            </select>
          </div>
          <div><div className="lbl">Nombre</div><input className="inp" value={form.nombre} onChange={e=>setForm(f=>({...f,nombre:e.target.value}))} placeholder="Prof. García"/></div>
          <div><div className="lbl">Email (opt.)</div><input className="inp" type="email" value={form.email} onChange={e=>setForm(f=>({...f,email:e.target.value}))}/></div>
          <div><div className="lbl">Estilo de evaluación</div><input className="inp" value={form.estilo} onChange={e=>setForm(f=>({...f,estilo:e.target.value}))} placeholder="Oral, múltiple choice..."/></div>
          <div style={{gridColumn:"1/-1"}}><div className="lbl">Observaciones</div><textarea className="inp" rows={2} value={form.obs} onChange={e=>setForm(f=>({...f,obs:e.target.value}))} style={{resize:"vertical"}}/></div>
        </div>
        <div style={{display:"flex",gap:8,marginTop:8}}>
          <button className="btn btn-primary" onClick={save}>{edit?"Guardar":"Agregar"}</button>
          {edit&&<button className="btn btn-ghost" onClick={()=>{setEdit(null);setForm({materiaId:"",nombre:"",email:"",obs:"",estilo:""});}}>✕</button>}
        </div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(250px,1fr))",gap:10}}>
        {profesores.map(p=>(
          <div key={p.id} className="card">
            <div style={{display:"flex",alignItems:"center",gap:9,marginBottom:8}}>
              <div style={{width:36,height:36,borderRadius:9,background:colMat(p.materiaId)+"22",display:"flex",alignItems:"center",justifyContent:"center",fontSize:17}}>👨‍🏫</div>
              <div style={{flex:1}}><div style={{fontWeight:700,fontSize:13,color:t.text}}>{p.nombre}</div><div style={{fontSize:11,color:t.text3}}>{nomMat(p.materiaId)}</div></div>
              <button className="btn btn-ghost" style={{padding:"3px 6px",fontSize:11}} onClick={()=>{setEdit(p.id);setForm({materiaId:p.materiaId,nombre:p.nombre,email:p.email,obs:p.obs,estilo:p.estilo});}}>✏️</button>
              <button className="btn btn-danger" style={{padding:"3px 6px",fontSize:11}} onClick={()=>upd("profesores",profesores.filter(x=>x.id!==p.id))}>🗑</button>
            </div>
            {p.email&&<div style={{fontSize:11,color:"#3B82F6",marginBottom:3}}>📧 {p.email}</div>}
            {p.estilo&&<div style={{fontSize:11,color:t.text3,marginBottom:3}}>📋 {p.estilo}</div>}
            {p.obs&&<div style={{fontSize:11,color:t.text3,background:t.hover,borderRadius:7,padding:"5px 9px"}}>{p.obs}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// HORARIO
// ════════════════════════════════════════════════════════════════════════════
function Horario({materias,horario:horarioRaw,upd,colMat,nomMat,tema:t}) {
  const horario = horarioRaw || [];
  const [form,setForm]=useState({dia:"Lunes",horaInicio:"07:15",horaFin:"07:55",materiaId:"",aula:""});
  const [showAdd,setShowAdd]=useState(false);

  const add=()=>{
    if (!form.materiaId||!form.horaInicio||!form.horaFin) return;
    upd("horario",[...horario,{id:uid(),...form}]);
    setShowAdd(false);
  };

  const todayN = DIAS[new Date().getDay()-1]||null;

  // Agrupar bloques por día, ordenados por hora inicio
  const bloquesPorDia = (dia) =>
    [...horario.filter(h=>h.dia===dia)].sort((a,b)=>a.horaInicio?.localeCompare(b.horaInicio));

  return (
    <div>
      <div className="sec-title">📅 Horario Semanal</div>
      <div className="sec-sub">Agregá bloques con hora de inicio y fin personalizados.</div>

      <div style={{display:"flex",gap:8,marginBottom:12}}>
        <button className="btn btn-primary" onClick={()=>setShowAdd(s=>!s)}>+ Bloque</button>
        <button className="btn btn-ghost" onClick={()=>window.print()}>🖨️ Imprimir</button>
      </div>

      {showAdd&&(
        <div className="card" style={{marginBottom:12}}>
          <div style={{fontWeight:600,fontSize:13,marginBottom:10,color:t.text}}>Nuevo bloque</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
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
            <div><div className="lbl">Aula (opt.)</div>
              <input className="inp" value={form.aula} onChange={e=>setForm(f=>({...f,aula:e.target.value}))} placeholder="Ej: A1"/>
            </div>
          </div>
          <div style={{display:"flex",gap:8,marginTop:10}}>
            <button className="btn btn-primary" onClick={add}>Agregar</button>
            <button className="btn btn-ghost" onClick={()=>setShowAdd(false)}>Cancelar</button>
          </div>
        </div>
      )}

      {/* Vista por día */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(160px,1fr))",gap:10}}>
        {DIAS.map(dia=>{
          const bloques=bloquesPorDia(dia);
          const esHoy=dia===todayN;
          return (
            <div key={dia} className="card" style={{
              border:esHoy?`2px solid #3B82F6`:`1.5px solid ${t.border}`,
              padding:12,
            }}>
              <div style={{fontWeight:700,fontSize:12,color:esHoy?"#3B82F6":t.text,marginBottom:8,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                {dia}
                {esHoy&&<span style={{fontSize:9,background:"#3B82F6",color:"#fff",padding:"1px 6px",borderRadius:99}}>HOY</span>}
              </div>
              {bloques.length===0&&(
                <div style={{fontSize:11,color:t.text4,textAlign:"center",padding:"10px 0"}}>Sin clases</div>
              )}
              {bloques.map(b=>(
                <div key={b.id} style={{
                  background:colMat(b.materiaId)+"22",
                  border:`1.5px solid ${colMat(b.materiaId)}55`,
                  borderRadius:8,padding:"6px 8px",marginBottom:6,position:"relative",
                }}>
                  <div style={{fontSize:10,fontWeight:700,color:t.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{nomMat(b.materiaId)}</div>
                  <div style={{fontSize:9,color:t.text3,fontFamily:"'DM Mono',monospace",marginTop:2}}>
                    {b.horaInicio} – {b.horaFin}
                  </div>
                  {b.aula&&<div style={{fontSize:9,color:t.text4}}>Aula {b.aula}</div>}
                  <button onClick={()=>upd("horario",horario.filter(h=>h.id!==b.id))}
                    style={{position:"absolute",top:3,right:4,background:"none",border:"none",fontSize:11,color:t.text4,cursor:"pointer",padding:"1px 3px"}}>×</button>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {/* Leyenda */}
      {horario.length>0&&(
        <div className="card" style={{marginTop:10,display:"flex",flexWrap:"wrap",gap:8}}>
          {(materias||[]).filter(m=>horario.some(h=>h.materiaId===m.id)).map(m=>(
            <div key={m.id} style={{display:"flex",alignItems:"center",gap:4,fontSize:11,color:t.text2}}>
              <div style={{width:9,height:9,borderRadius:2,background:m.color}}/>{m.nombre}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// ESTADÍSTICAS
// ════════════════════════════════════════════════════════════════════════════
function Estadisticas({materias,promedioMat,calificaciones,config,tema:t}) {
  const allP=( materias||[]).map(m=>({m,v:promedioMat(m.id)})).filter(x=>x.v!==null).sort((a,b)=>b.v-a.v);
  const pred=matId=>{
    const vs=[1,2,3].map(t2=>promedioMat(matId,t2)).filter(v=>v!==null);
    if (vs.length<2) return null;
    const tr=vs[vs.length-1]-vs[0];
    return Math.min(10,Math.max(1,vs[vs.length-1]+tr*0.5)).toFixed(1);
  };

  const imprimirAnual = () => {
    const filas = (materias||[]).map(m=>{
      const vs = [1,2,3].map(t2=>promedioMat(m.id,t2));
      const anual = promedioMat(m.id);
      const p = pred(m.id);
      return `<tr>
        <td>${m.nombre}</td>
        <td>${vs[0]?vs[0].toFixed(1):"—"}</td>
        <td>${vs[1]?vs[1].toFixed(1):"—"}</td>
        <td>${vs[2]?vs[2].toFixed(1):"—"}</td>
        <td style="font-weight:700">${anual?anual.toFixed(2):"—"}</td>
        <td style="color:#8B5CF6">${p?`~${p}`:"—"}</td>
      </tr>`;
    }).join("");
    const w = window.open("","_blank");
    w.document.write(`<!DOCTYPE html><html><head><title>EduTrack — Resumen Anual</title>
      <style>body{font-family:sans-serif;padding:32px;color:#0F172A}h1{font-size:20px;margin-bottom:4px}h2{font-size:14px;color:#64748B;font-weight:400;margin-bottom:24px}
      table{width:100%;border-collapse:collapse}th{text-align:left;font-size:11px;color:#94A3B8;text-transform:uppercase;padding:6px 10px;border-bottom:2px solid #F1F5F9}
      td{padding:8px 10px;font-size:13px;border-bottom:1px solid #F8FAFC}</style></head>
      <body><h1>📈 EduTrack — Resumen Anual</h1>
      <h2>${config?.alumno} · ${config?.nombre} · ${config?.anio}</h2>
      <table><thead><tr><th>Materia</th><th>1°T</th><th>2°T</th><th>3°T</th><th>Promedio</th><th>Predicción</th></tr></thead>
      <tbody>${filas}</tbody></table>
      <p style="font-size:11px;color:#94A3B8">Generado por EduTrack · ${new Date().toLocaleDateString("es-AR")}</p>
      <script>window.onload=function(){window.print();}<\/script>
      </body></html>`);
    w.document.close();
  };

  return (
    <div>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4,flexWrap:"wrap",gap:8}}>
        <div className="sec-title">📈 Estadísticas</div>
        <button className="btn btn-ghost" onClick={imprimirAnual}>🖨️ Imprimir / PDF</button>
      </div>
      <div className="sec-sub">Rendimiento, comparaciones y predicciones.</div>
      <div className="g2" style={{marginBottom:14}}>
        <div className="card">
          <div style={{fontWeight:700,fontSize:14,marginBottom:12,color:t.text}}>🏆 Ranking de Materias</div>
          {allP.length===0&&<div style={{color:t.text4,fontSize:13}}>Sin datos.</div>}
          {allP.map((x,i)=>(
            <div key={x.m.id} style={{display:"flex",alignItems:"center",gap:10,marginBottom:9}}>
              <span style={{width:19,height:19,borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:700,flexShrink:0,
                background:i===0?"#FEF3C7":i===1?"#F1F5F9":i===2?"#FEF2F2":t.hover,
                color:i===0?"#D97706":t.text3}}>{i+1}</span>
              <div style={{flex:1}}>
                <div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                  <span style={{fontSize:12,fontWeight:500,color:t.text2}}>{x.m.nombre}</span>
                  <span style={{fontSize:12,fontWeight:800,fontFamily:"'DM Mono',monospace",color:x.m.color}}>{x.v.toFixed(2)}</span>
                </div>
                <div style={{height:4,background:t.hover,borderRadius:99}}><div style={{width:`${x.v/10*100}%`,height:"100%",borderRadius:99,background:x.m.color}}/></div>
              </div>
            </div>
          ))}
        </div>
        <div className="card">
          <div style={{fontWeight:700,fontSize:14,marginBottom:12,color:t.text}}>📊 Comparación Trimestral</div>
          <div className="tscroll">
            <table>
              <thead><tr>
                <th>Materia</th><th style={{textAlign:"center"}}>1°T</th>
                <th style={{textAlign:"center"}}>2°T</th><th style={{textAlign:"center"}}>3°T</th>
                <th style={{textAlign:"center"}}>Pred.</th>
              </tr></thead>
              <tbody>
                {(materias||[]).map(m=>{
                  const vs=[1,2,3].map(t2=>promedioMat(m.id,t2)); const p=pred(m.id);
                  return (
                    <tr key={m.id}>
                      <td><div style={{display:"flex",alignItems:"center",gap:5}}>
                        <div style={{width:6,height:6,borderRadius:"50%",background:m.color,flexShrink:0}}/>
                        <span style={{fontSize:11,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",maxWidth:80,color:t.text2}}>{m.nombre}</span>
                      </div></td>
                      {vs.map((v,i)=>(
                        <td key={i} style={{textAlign:"center",fontFamily:"'DM Mono',monospace",fontSize:13,fontWeight:700,
                          color:v?(v>=7?"#059669":v>=6?"#D97706":"#DC2626"):t.text4}}>
                          {v?v.toFixed(1):"—"}
                        </td>
                      ))}
                      <td style={{textAlign:"center",fontFamily:"'DM Mono',monospace",fontSize:12,color:p?"#8B5CF6":t.text4,fontWeight:700}}>
                        {p?`~${p}`:"—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{marginTop:6,fontSize:10,color:t.text4}}>* (~) Predicción basada en tendencia trimestral.</div>
        </div>
      </div>
      <div className="card">
        <div style={{fontWeight:700,fontSize:14,marginBottom:12,color:t.text}}>📈 Evolución por Materia</div>
        <div style={{overflowX:"auto"}}>
          <svg width="100%" height="190" viewBox="0 0 540 175" preserveAspectRatio="xMidYMid meet" style={{minWidth:280}}>
            {[2,4,6,8,10].map(v=>(
              <g key={v}>
                <line x1={34} y1={175-v*15} x2={520} y2={175-v*15} stroke={t.border} strokeWidth={1}/>
                <text x={26} y={175-v*15+4} textAnchor="end" fontSize={8} fill={t.text4}>{v}</text>
              </g>
            ))}
            {[1,2,3].map(t2=>(
              <text key={t2} x={34+(t2-1)*243} y={188} fontSize={8} fill={t.text4} textAnchor="middle">{TRI_LBL[t2-1]}</text>
            ))}
            {(materias||[]).slice(0,6).map(m=>{
              const pts=[1,2,3].map((t2,i)=>{const v=promedioMat(m.id,t2);return v?{x:34+i*243,y:175-v*15}:null;}).filter(Boolean);
              if (pts.length<2) return null;
              const d=pts.map((p,i)=>`${i===0?"M":"L"} ${p.x} ${p.y}`).join(" ");
              return (
                <g key={m.id}>
                  <path d={d} fill="none" stroke={m.color} strokeWidth={2} strokeLinecap="round"/>
                  {pts.map((p,i)=>(
                    <circle key={i} cx={p.x} cy={p.y} r={4} fill={m.color} stroke={t.card} strokeWidth={1.5}>
                      <title>{m.nombre}: {promedioMat(m.id,i+1)?.toFixed(1)}</title>
                    </circle>
                  ))}
                </g>
              );
            })}
          </svg>
          <div style={{display:"flex",flexWrap:"wrap",gap:8,marginTop:4}}>
            {(materias||[]).slice(0,6).map(m=>(
              <div key={m.id} style={{display:"flex",alignItems:"center",gap:4,fontSize:11,color:t.text3}}>
                <div style={{width:12,height:2,background:m.color,borderRadius:99}}/>{m.nombre}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}


// ════════════════════════════════════════════════════════════════════════════
// ASK EDUTRACK
// ════════════════════════════════════════════════════════════════════════════
function AskEduTrack({materias,calificaciones,agenda,asistencia,trimestres,config,promedioMat,promedioGeneral,nomMat,upd,onClose,tema:t}) {
  const [msgs,    setMsgs]    = React.useState([]);
  const [input,   setInput]   = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [pending, setPending] = React.useState(null);
  const endRef   = React.useRef(null);
  const inputRef = React.useRef(null);

  React.useEffect(() => { endRef.current?.scrollIntoView({behavior:"smooth"}); }, [msgs, loading]);
  React.useEffect(() => { inputRef.current?.focus(); }, []);

  const buildContext = () => {
    const esNum = v => v!=="PENDIENTE"&&!isNaN(Number(v))&&v?.trim()!=="";
    const redMed = v => Math.ceil(v*2)/2;
    const materiasCtx = (materias||[]).map(m => {
      const cals = (calificaciones||[]).filter(c=>c.materiaId===m.id);
      const promedios = [1,2,3].map(tri => {
        const ns = cals.filter(c=>c.trimestre===tri&&esNum(c.valor)).map(c=>Number(c.valor));
        return ns.length ? redMed(ns.reduce((a,b)=>a+b,0)/ns.length) : null;
      });
      const promAnual = (() => {
        const ns = cals.filter(c=>esNum(c.valor)).map(c=>Number(c.valor));
        return ns.length ? ns.reduce((a,b)=>a+b,0)/ns.length : null;
      })();
      return {id:m.id,nombre:m.nombre,escala:m.escala||"numerica",promedio1T:promedios[0],promedio2T:promedios[1],promedio3T:promedios[2],promedioAnual:promAnual,totalNotas:cals.length,notas:cals.map(c=>({valor:c.valor,tipo:c.tipo,desc:c.desc,fecha:c.fecha,trimestre:c.trimestre}))};
    });
    const calcT = (arr) => (arr||[]).reduce((acc,a)=>{
      if(a.tipo==="tardanza") return acc;
      if(a.valor!==undefined) return acc+Number(a.valor);
      return acc+(a.media?0.5:1);
    },0);
    return {
      alumno:config?.alumno||"",anio:config?.anio||"",escuela:config?.nombre||"",
      fechaHoy:today(),promedioGeneralAnual:promedioGeneral,
      materias:materiasCtx,
      agenda:(agenda||[]).map(a=>({id:a.id,titulo:a.titulo,tipo:a.tipo,fecha:a.fecha,estado:a.estado,materiaId:a.materiaId,materiaNombre:nomMat(a.materiaId),detalle:a.detalle})),
      asistencia:{totalInasistencias:calcT(asistencia),tardanzas:(asistencia||[]).filter(a=>a.tipo==="tardanza").length,registros:(asistencia||[]).map(a=>({tipo:a.tipo,fecha:a.fecha,valor:a.valor,obs:a.obs}))},
      trimestres:(trimestres||[]).map((tr,i)=>({numero:i+1,inicio:tr.inicio,fin:tr.fin,cerrado:tr.cerrado}))
    };
  };

  const SYSTEM = `Sos el asistente de EduTrack, la app escolar de Nico (3° Economía, Argentina). Tenés acceso a sus datos reales. Respondé en español, conciso y directo.

CAPACIDADES:
1. CONSULTAS: respondé preguntas sobre notas, promedios, agenda, asistencia.
2. ACCIONES: cuando el usuario pida crear o modificar algo, incluí un bloque así al final de tu respuesta:
<action>{"tipo":"crear_agenda","datos":{"titulo":"...","fecha":"YYYY-MM-DD","tipo":"Evaluación|TP|Tarea","materiaId":"...","estado":"Pendiente","tipoEval":"Escrita"}}</action>

Acciones disponibles:
- crear_agenda: campos: titulo, fecha, tipo, materiaId, estado, tipoEval, detalle, prioridad
- marcar_completado: campos: agendaId
- crear_nota: campos: materiaId, valor, tipo, desc, fecha, trimestre (número 1/2/3)

Reglas: nunca inventes datos, usá el materiaId exacto del contexto, fechas en YYYY-MM-DD.`;

  const parseAction = (text) => {
    const m = text.match(/<action>([\s\S]*?)<\/action>/);
    if (!m) return null;
    try { return JSON.parse(m[1].trim()); } catch { return null; }
  };

  const cleanText = (text) => text.replace(/<action>[\s\S]*?<\/action>/g,"").trim();

  const ejecutar = (accion) => {
    const uid2 = () => Math.random().toString(36).slice(2,10);
    if (accion.tipo==="crear_agenda") {
      upd("agenda",[...(agenda||[]),{id:uid2(),...accion.datos,estado:accion.datos.estado||"Pendiente"}]);
      return "✅ Ítem agregado a la agenda.";
    }
    if (accion.tipo==="marcar_completado") {
      upd("agenda",(agenda||[]).map(a=>a.id===accion.datos.agendaId?{...a,estado:"Completado"}:a));
      return "✅ Marcado como completado.";
    }
    if (accion.tipo==="crear_nota") {
      upd("calificaciones",[...(calificaciones||[]),{id:uid2(),...accion.datos}]);
      return "✅ Nota cargada en Calificaciones.";
    }
    return "Acción no reconocida.";
  };

  const confirmar = () => {
    if (!pending) return;
    const r = ejecutar(pending.accion);
    setMsgs(m=>[...m,{role:"assistant",text:r}]);
    setPending(null);
  };

  const cancelar = () => {
    setMsgs(m=>[...m,{role:"assistant",text:"Cancelado, no se hizo ningún cambio."}]);
    setPending(null);
  };

  const send = async () => {
    const txt = input.trim();
    if (!txt||loading) return;
    setInput("");
    const newMsgs = [...msgs,{role:"user",text:txt}];
    setMsgs(newMsgs);
    setLoading(true);
    try {
      const ctx = buildContext();
      const apiMsgs = [
        {role:"user",content:`DATOS DE EDUTRACK:\n${JSON.stringify(ctx,null,2)}`},
        {role:"assistant",content:"Entendido, tengo acceso a todos tus datos. ¿En qué te ayudo?"},
        ...newMsgs.map(m=>({role:m.role==="user"?"user":"assistant",content:m.text}))
      ];
      const res = await fetch("https://api.anthropic.com/v1/messages",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({model:"claude-sonnet-4-6",max_tokens:1000,system:SYSTEM,messages:apiMsgs})
      });
      const data = await res.json();
      const raw = data.content?.[0]?.text||"No pude procesar la respuesta.";
      const accion = parseAction(raw);
      const display = cleanText(raw);
      setMsgs(m=>[...m,{role:"assistant",text:display}]);
      if (accion) {
        const desc = accion.tipo==="crear_agenda"
          ? `Agregar "${accion.datos.titulo}" (${accion.datos.tipo}) para el ${accion.datos.fecha}`
          : accion.tipo==="marcar_completado" ? "Marcar el ítem como completado"
          : accion.tipo==="crear_nota" ? `Cargar nota ${accion.datos.valor} en ${nomMat(accion.datos.materiaId)}`
          : "Ejecutar acción";
        setPending({accion,desc});
      }
    } catch(e) {
      setMsgs(m=>[...m,{role:"assistant",text:"Hubo un error al conectar con el asistente."}]);
    }
    setLoading(false);
  };

  const SUGS = [
    "¿Cuál fue mi mejor trimestre?",
    "¿Qué materia bajó más este año?",
    "¿Cuántas evaluaciones tuve este mes?",
    "¿Qué necesito para llegar a 9 en Matemática?",
    "¿Cuántas inasistencias llevo?",
    "Agregá una evaluación de Física para el viernes",
  ];

  return (
    <div style={{position:"fixed",inset:0,zIndex:950,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"flex-end",background:"rgba(0,0,0,.45)",backdropFilter:"blur(3px)"}}
      onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
      <div style={{width:"100%",maxWidth:560,background:t.card,borderRadius:"20px 20px 0 0",boxShadow:"0 -8px 40px rgba(0,0,0,.2)",display:"flex",flexDirection:"column",maxHeight:"85vh"}}
        onClick={e=>e.stopPropagation()}>

        <div style={{padding:"14px 16px 10px",borderBottom:`1px solid ${t.border}`,display:"flex",alignItems:"center",gap:10,flexShrink:0}}>
          <div style={{width:32,height:32,borderRadius:10,background:"linear-gradient(135deg,#6366F1,#8B5CF6)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:16}}>✦</div>
          <div style={{flex:1}}>
            <div style={{fontWeight:800,fontSize:14,color:t.text,letterSpacing:"-.01em"}}>Ask EduTrack</div>
            <div style={{fontSize:11,color:t.text4}}>Preguntá sobre tus datos o pedí acciones</div>
          </div>
          <button onClick={onClose} style={{background:"none",border:"none",fontSize:20,color:t.text4,cursor:"pointer",lineHeight:1}}>✕</button>
        </div>

        <div style={{flex:1,overflowY:"auto",padding:"12px 14px",display:"flex",flexDirection:"column",gap:8}}>
          {msgs.length===0&&(
            <div>
              <div style={{fontSize:12,color:t.text4,marginBottom:10,textAlign:"center"}}>Algunos ejemplos de lo que podés preguntarme:</div>
              <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
                {SUGS.map((s,i)=>(
                  <button key={i} onClick={()=>{setInput(s);inputRef.current?.focus();}}
                    style={{fontSize:11,padding:"5px 10px",borderRadius:99,background:t.hover,color:t.text2,border:`1px solid ${t.border}`,cursor:"pointer",textAlign:"left"}}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {msgs.map((m,i)=>(
            <div key={i} style={{display:"flex",justifyContent:m.role==="user"?"flex-end":"flex-start"}}>
              <div style={{
                maxWidth:"85%",padding:"8px 12px",
                borderRadius:m.role==="user"?"14px 14px 4px 14px":"14px 14px 14px 4px",
                background:m.role==="user"?"linear-gradient(135deg,#6366F1,#8B5CF6)":t.hover,
                color:m.role==="user"?"#fff":t.text,
                fontSize:13,lineHeight:1.5,whiteSpace:"pre-wrap"
              }}>
                {m.text}
              </div>
            </div>
          ))}

          {pending&&(
            <div style={{background:"#EFF6FF",border:"1.5px solid #BFDBFE",borderRadius:12,padding:"10px 14px"}}>
              <div style={{fontSize:12,color:"#1E40AF",fontWeight:600,marginBottom:6}}>⚡ Confirmar acción</div>
              <div style={{fontSize:13,color:"#1E3A8A",marginBottom:10}}>{pending.desc}</div>
              <div style={{display:"flex",gap:8}}>
                <button className="btn btn-primary" style={{flex:1,fontSize:12}} onClick={confirmar}>✓ Confirmar</button>
                <button className="btn btn-ghost" style={{flex:1,fontSize:12}} onClick={cancelar}>✕ Cancelar</button>
              </div>
            </div>
          )}

          {loading&&(
            <div style={{display:"flex",justifyContent:"flex-start"}}>
              <div style={{padding:"10px 14px",borderRadius:"14px 14px 14px 4px",background:t.hover,display:"flex",gap:4,alignItems:"center"}}>
                {[0,1,2].map(i=>(
                  <span key={i} style={{width:6,height:6,borderRadius:"50%",background:"#8B5CF6",display:"inline-block",animation:`askbounce .8s ${i*0.15}s infinite`}}/>
                ))}
              </div>
            </div>
          )}
          <div ref={endRef}/>
        </div>

        <div style={{padding:"10px 12px",borderTop:`1px solid ${t.border}`,display:"flex",gap:8,flexShrink:0}}>
          <input ref={inputRef} className="inp" style={{flex:1,fontSize:13}}
            value={input} onChange={e=>setInput(e.target.value)}
            onKeyDown={e=>e.key==="Enter"&&!e.shiftKey&&send()}
            placeholder="Preguntá algo o pedí una acción..."/>
          <button className="btn btn-primary" style={{padding:"0 16px",fontSize:16,flexShrink:0}} onClick={send} disabled={loading||!input.trim()}>↑</button>
        </div>
      </div>
      <style>{`@keyframes askbounce{0%,80%,100%{transform:translateY(0)}40%{transform:translateY(-5px)}}`}</style>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIGURACIÓN
// ════════════════════════════════════════════════════════════════════════════
function Configuracion({config:configRaw,trimestres:triRaw,diasEspeciales:diasRaw,enlaces:enlacesRaw,upd,setData,save,user,conectarCalendar,tema:t}) {
  const config         = configRaw || INIT.config;
  const trimestres     = triRaw    || INIT.trimestres;
  const diasEspeciales = diasRaw   || [];
  const enlaces        = enlacesRaw|| [];

  const [formC,setFormC]=useState(config);
  const [formT,setFormT]=useState(trimestres);
  const [formD,setFormD]=useState({fecha:today(),tipo:"feriado",desc:""});
  const [formE,setFormE]=useState({icono:"🔗",nombre:"",url:""});

  const saveC=()=>upd("config",{...formC,darkMode:config.darkMode});
  const saveT=()=>upd("trimestres",formT);
  const addD=()=>{
    if (!formD.fecha) return;
    upd("diasEspeciales",[...diasEspeciales,{id:uid(),...formD}]);
    setFormD(f=>({...f,desc:""}));
  };
  const reset=()=>{
    if (!window.confirm("¿Resetear TODOS los datos?")) return;
    const nd={...INIT,config:{...INIT.config,alumno:user.displayName||"Estudiante"}};
    setData(nd); save(nd);
  };

  return (
    <div>
      <div className="sec-title">⚙️ Configuración</div>
      <div className="sec-sub">Datos personales y calendario escolar.</div>
      <div className="g2" style={{marginBottom:14}}>
        <div className="card">
          <div style={{fontWeight:700,fontSize:14,marginBottom:12,color:t.text}}>👤 Datos Personales</div>
          <div style={{marginBottom:8}}><div className="lbl">Nombre</div><input className="inp" value={formC.alumno} onChange={e=>setFormC(f=>({...f,alumno:e.target.value}))}/></div>
          <div style={{marginBottom:8}}><div className="lbl">Institución</div><input className="inp" value={formC.nombre} onChange={e=>setFormC(f=>({...f,nombre:e.target.value}))}/></div>
          <div style={{marginBottom:8}}><div className="lbl">Año lectivo</div><input className="inp" value={formC.anio} onChange={e=>setFormC(f=>({...f,anio:e.target.value}))}/></div>
          <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:12,cursor:"pointer"}} onClick={()=>setFormC(f=>({...f,motivacion:!f.motivacion}))}>
            <input type="checkbox" checked={formC.motivacion} readOnly style={{width:14,height:14}}/>
            <span style={{fontSize:13,color:t.text2}}>Mostrar frase motivacional</span>
          </div>
          <button className="btn btn-primary" onClick={saveC}>Guardar</button>
          <div style={{marginTop:14,paddingTop:12,borderTop:`1.5px solid ${t.border}`}}>
            <div style={{display:"flex",alignItems:"center",gap:9,marginBottom:10}}>
              <img src={user.photoURL} alt="" style={{width:30,height:30,borderRadius:"50%"}}/>
              <div>
                <div style={{fontSize:12,fontWeight:600,color:t.text}}>{user.displayName}</div>
                <div style={{fontSize:10,color:t.text4}}>{user.email}</div>
              </div>
            </div>
            <button className="btn btn-ghost" style={{width:"100%",display:"flex",alignItems:"center",gap:8,justifyContent:"center",fontSize:12}} onClick={conectarCalendar}>
              <svg width="14" height="14" viewBox="0 0 48 48"><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.16C6.51 42.68 14.62 48 24 48z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.16C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.33 2.56 13.22l7.98 6.16C12.43 13.72 17.74 9.5 24 9.5z"/></svg>
              {localStorage.getItem("gcal_token") ? "✅ Google Calendar conectado" : "Conectar Google Calendar"}
            </button>
            {localStorage.getItem("gcal_token")&&(
              <div style={{fontSize:10,color:t.text4,marginTop:4,textAlign:"center"}}>
                Los nuevos eventos se crean automáticamente en tu calendario.
                <button style={{background:"none",border:"none",color:t.text4,cursor:"pointer",fontSize:10,textDecoration:"underline",marginLeft:4}}
                  onClick={()=>{localStorage.removeItem("gcal_token");window.location.reload();}}>
                  Desconectar
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="card">
          <div style={{fontWeight:700,fontSize:14,marginBottom:12,color:t.text}}>📆 Fechas de Trimestres</div>
          {[0,1,2].map(i=>(
            <div key={i} style={{marginBottom:10}}>
              <div style={{fontWeight:600,fontSize:12,color:t.text2,marginBottom:4}}>{TRI_LBL[i]}</div>
              <div className="rw">
                <div style={{flex:1}}><div className="lbl">Inicio</div>
                  <input type="date" className="inp" value={formT[i].inicio} onChange={e=>setFormT(t2=>t2.map((x,j)=>j===i?{...x,inicio:e.target.value}:x))}/>
                </div>
                <div style={{flex:1}}><div className="lbl">Fin</div>
                  <input type="date" className="inp" value={formT[i].fin} onChange={e=>setFormT(t2=>t2.map((x,j)=>j===i?{...x,fin:e.target.value}:x))}/>
                </div>
              </div>
            </div>
          ))}
          <button className="btn btn-primary" onClick={saveT}>Guardar fechas</button>
        </div>
      </div>

      <div className="card" style={{marginBottom:12}}>
        <div style={{fontWeight:700,fontSize:14,marginBottom:10,color:t.text}}>🗓 Feriados, Vacaciones y Festivos</div>
        <div className="rw" style={{marginBottom:10}}>
          <div><div className="lbl">Fecha</div><input type="date" className="inp" value={formD.fecha} onChange={e=>setFormD(f=>({...f,fecha:e.target.value}))}/></div>
          <div><div className="lbl">Tipo</div>
            <select className="inp" value={formD.tipo} onChange={e=>setFormD(f=>({...f,tipo:e.target.value}))}>
              <option value="feriado">Feriado Nacional</option>
              <option value="festivo">Día Festivo</option>
              <option value="vacaciones">Vacaciones</option>
            </select>
          </div>
          <div style={{flex:1}}><div className="lbl">Descripción</div>
            <input className="inp" value={formD.desc} onChange={e=>setFormD(f=>({...f,desc:e.target.value}))} placeholder="Ej: Día del Maestro"/>
          </div>
          <button className="btn btn-primary" onClick={addD}>Agregar</button>
        </div>
        {diasEspeciales.length>0&&(
          <div className="tscroll">
            <table>
              <thead><tr><th>Fecha</th><th>Tipo</th><th>Descripción</th><th/></tr></thead>
              <tbody>
                {[...diasEspeciales].sort((a,b)=>a.fecha.localeCompare(b.fecha)).map(d=>{
                  const cfg=d.tipo==="feriado"?{bg:"#FEF3C7",c:"#92400E",l:"Feriado"}
                    :d.tipo==="vacaciones"?{bg:"#EFF6FF",c:"#1D4ED8",l:"Vacaciones"}
                    :{bg:"#F0FDF4",c:"#166534",l:"Festivo"};
                  return (
                    <tr key={d.id}>
                      <td style={{fontFamily:"'DM Mono',monospace",fontSize:11,whiteSpace:"nowrap",color:t.text2}}>{fmtFull(d.fecha)}</td>
                      <td><span className="badge" style={{background:cfg.bg,color:cfg.c}}>{cfg.l}</span></td>
                      <td style={{color:t.text2}}>{d.desc||"—"}</td>
                      <td><button className="btn btn-danger" style={{padding:"3px 6px",fontSize:11}} onClick={()=>upd("diasEspeciales",diasEspeciales.filter(x=>x.id!==d.id))}>🗑</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Enlaces rápidos */}
      <div className="card" style={{marginBottom:12}}>
        <div style={{fontWeight:700,fontSize:14,marginBottom:10,color:t.text}}>🔗 Enlaces Rápidos</div>
        <div style={{fontSize:12,color:t.text3,marginBottom:10}}>Agregá accesos directos que aparecen en el Dashboard.</div>
        <div className="rw" style={{marginBottom:10}}>
          <div style={{width:58}}>
            <div className="lbl">Ícono</div>
            <input className="inp" value={formE.icono}
              onChange={e=>setFormE(f=>({...f,icono:e.target.value}))}
              placeholder="🏫" style={{textAlign:"center",fontSize:18,padding:"7px 4px"}}/>
          </div>
          <div style={{flex:1,minWidth:110}}>
            <div className="lbl">Nombre</div>
            <input className="inp" value={formE.nombre}
              onChange={e=>setFormE(f=>({...f,nombre:e.target.value}))}
              placeholder="Plataforma del colegio"/>
          </div>
          <div style={{flex:2,minWidth:140}}>
            <div className="lbl">URL</div>
            <input className="inp" value={formE.url}
              onChange={e=>setFormE(f=>({...f,url:e.target.value}))}
              placeholder="https://..."/>
          </div>
          <button className="btn btn-primary" onClick={()=>{
            if (!formE.nombre.trim()||!formE.url.trim()) return;
            upd("enlaces",[...enlaces,{id:uid(),...formE}]);
            setFormE({icono:"🔗",nombre:"",url:""});
          }}>Agregar</button>
        </div>
        {enlaces.length>0&&(
          <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
            {enlaces.map(e=>(
              <div key={e.id} style={{display:"flex",alignItems:"center",gap:6,background:t.hover,
                borderRadius:9,padding:"6px 12px",border:`1.5px solid ${t.border}`}}>
                <span style={{fontSize:16}}>{e.icono}</span>
                <span style={{fontSize:12,fontWeight:500,color:t.text2}}>{e.nombre}</span>
                <button onClick={()=>upd("enlaces",enlaces.filter(x=>x.id!==e.id))}
                  style={{background:"none",border:"none",color:t.text4,cursor:"pointer",fontSize:14,padding:"0 2px",lineHeight:1}}>×</button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card" style={{border:"1.5px solid #FEE2E2"}}>
        <div style={{fontWeight:700,fontSize:14,color:"#DC2626",marginBottom:5}}>⚠️ Zona de Peligro</div>
        <div style={{fontSize:13,color:t.text3,marginBottom:10}}>Elimina todos tus datos permanentemente.</div>
        <button className="btn btn-danger" onClick={reset}>🗑 Resetear todos los datos</button>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// INFORMES
// ════════════════════════════════════════════════════════════════════════════

function Informes({materias,calificaciones:calsRaw,trimestres:triRaw,config,promedioMat,promedioGeneral,colMat,nomMat,tema:t}) {
  const calificaciones = calsRaw || [];
  const trimestres     = triRaw  || INIT.trimestres;

  const [tipo, setTipo] = useState("trimestre");
  const [tri,  setTri]  = useState(1);

  const calsFiltradas = tipo === "anual"
    ? calificaciones
    : calificaciones.filter(c => Number(c.trimestre||1) === tri);

  const esNum = v => v !== "PENDIENTE" && !isNaN(Number(v)) && v?.trim() !== "";

  const notaStyle = (valor) => {
    if (valor === "PENDIENTE") return {display:"inline-block",padding:"2px 9px",borderRadius:99,fontWeight:700,fontSize:12,fontFamily:"'DM Mono',monospace",background:"#FFF7ED",color:"#C2410C"};
    if (!esNum(valor)) return {display:"inline-block",padding:"2px 9px",borderRadius:99,fontWeight:700,fontSize:12,fontFamily:"'DM Mono',monospace",background:"#F5F3FF",color:"#6D28D9"};
    const n = Number(valor);
    return {display:"inline-block",padding:"2px 9px",borderRadius:99,fontWeight:700,fontSize:12,fontFamily:"'DM Mono',monospace",
      background:n>=7?"#ECFDF5":n>=6?"#FFFBEB":"#FEF2F2",
      color:n>=7?"#065F46":n>=6?"#92400E":"#991B1B"};
  };

  const generarPDF = () => {
    const alumno  = config?.alumno || "Estudiante";
    const escuela = config?.nombre || "";
    const anio    = config?.anio   || "";
    const fechaGen = new Date().toLocaleDateString("es-AR",{day:"numeric",month:"long",year:"numeric"});
    const titulo  = tipo === "anual"
      ? `Informe Anual — ${anio}`
      : `Informe ${TRI_LBL[tri-1]} — ${anio}`;

    const filasMaterias = (materias||[]).map(m => {
      const calsM = calsFiltradas.filter(c => c.materiaId === m.id);
      if (calsM.length === 0) return "";
      const promAnual = promedioMat(m.id, tipo==="anual" ? null : tri);
      const promCell = promAnual !== null
        ? `<td style="text-align:center;font-weight:800;font-size:15px;color:${promAnual>=7?"#059669":promAnual>=6?"#D97706":"#DC2626"}">${promAnual.toFixed(1)}</td>`
        : `<td style="text-align:center;color:#94A3B8">—</td>`;
      const promediosTri = tipo === "anual"
        ? [1,2,3].map(t2 => {
            const v = promedioMat(m.id, t2);
            return v !== null
              ? `<td style="text-align:center;font-weight:700;color:${v>=7?"#059669":v>=6?"#D97706":"#DC2626"}">${v.toFixed(1)}</td>`
              : `<td style="text-align:center;color:#94A3B8">—</td>`;
          }).join("")
        : "";
      const notasRows = [...calsM].sort((a,b)=>(b.fecha||"").localeCompare(a.fecha||"")).map(c => {
        const n = esNum(c.valor) ? Number(c.valor) : null;
        const color = c.valor==="PENDIENTE"?"#C2410C":!esNum(c.valor)?"#6D28D9":n>=7?"#059669":n>=6?"#D97706":"#DC2626";
        const bg    = c.valor==="PENDIENTE"?"#FFF7ED":!esNum(c.valor)?"#F5F3FF":n>=7?"#ECFDF5":n>=6?"#FFFBEB":"#FEF2F2";
        return `<tr style="background:#FAFAFA">
          <td style="padding:5px 12px 5px 28px;font-size:11px;color:#64748B">${c.fecha?fmtFull(c.fecha):"—"}</td>
          <td style="padding:5px 8px;font-size:11px;color:#64748B">${c.tipo||"—"}</td>
          <td style="padding:5px 8px;font-size:11px;color:#475569">${c.desc||"—"}</td>
          ${tipo==="anual"?`<td style="text-align:center;font-size:10px;color:#94A3B8">${TRI_LBL[(c.trimestre||1)-1]}</td>`:""}
          <td style="text-align:center;padding:5px 8px"><span style="display:inline-block;padding:2px 8px;border-radius:99px;font-weight:700;font-size:11px;background:${bg};color:${color}">${c.valor}</span></td>
        </tr>`;
      }).join("");
      return `
        <tr style="background:#F8FAFC;border-top:2px solid #E2E8F0">
          <td colspan="2" style="padding:10px 12px">
            <div style="display:flex;align-items:center;gap:8px">
              <div style="width:10px;height:10px;border-radius:50%;background:${m.color};flex-shrink:0"></div>
              <span style="font-weight:700;font-size:13px;color:#0F172A">${m.nombre}</span>
            </div>
          </td>
          ${tipo==="anual" ? promediosTri : ""}
          ${promCell}
        </tr>${notasRows}`;
    }).join("");

    const ps = (materias||[]).map(m => promedioMat(m.id, tipo==="anual"?null:tri)).filter(v=>v!==null);
    const pg = tipo==="anual"
      ? (ps.length ? ps.reduce((a,b)=>a+b,0)/ps.length : null)
      : (ps.length ? Math.ceil(ps.reduce((a,b)=>a+b,0)/ps.length*2)/2 : null);
    const promedioFinalHTML = pg
      ? `<div style="margin-top:28px;padding:16px 20px;background:#EFF6FF;border:1.5px solid #BFDBFE;border-radius:12px;display:flex;justify-content:space-between;align-items:center">
          <div style="font-weight:700;font-size:14px;color:#1D4ED8">Promedio General${tipo==="anual"?" Anual":` — ${TRI_LBL[tri-1]}`}</div>
          <div style="font-size:32px;font-weight:800;font-family:monospace;color:#1D4ED8">${pg.toFixed(2)}</div>
        </div>` : "";

    const w = window.open("","_blank");
    w.document.write(`<!DOCTYPE html><html lang="es"><head>
      <meta charset="UTF-8"><title>EduTrack — ${titulo}</title>
      <style>
        *{box-sizing:border-box;margin:0;padding:0}
        body{font-family:'Segoe UI',sans-serif;padding:36px;color:#0F172A;background:#fff}
        .header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:28px;padding-bottom:16px;border-bottom:2px solid #E2E8F0}
        .titulo{font-size:22px;font-weight:800;color:#0F172A;letter-spacing:-.02em;margin-top:6px}
        .subtitulo{font-size:13px;color:#64748B;margin-top:3px}
        .alumno-box{text-align:right}
        .alumno-nombre{font-size:15px;font-weight:700;color:#0F172A}
        .alumno-sub{font-size:12px;color:#64748B;margin-top:2px}
        table{width:100%;border-collapse:collapse;margin-top:8px}
        th{text-align:left;font-size:10px;font-weight:700;color:#94A3B8;text-transform:uppercase;letter-spacing:.06em;padding:8px 12px;border-bottom:1.5px solid #E2E8F0;background:#F8FAFC}
        td{padding:8px 12px;border-bottom:1px solid #F1F5F9}
        .footer{margin-top:28px;font-size:10px;color:#94A3B8;text-align:center;padding-top:12px;border-top:1px solid #F1F5F9}
        @media print{body{padding:20px}@page{margin:1cm}}
      </style>
    </head><body>
      <div class="header">
        <div>
          <div style="font-size:28px">🎓</div>
          <div class="titulo">${titulo}</div>
          <div class="subtitulo">EduTrack — Informe de calificaciones</div>
        </div>
        <div class="alumno-box">
          <div class="alumno-nombre">${alumno}</div>
          <div class="alumno-sub">${escuela}</div>
          <div class="alumno-sub">${anio}</div>
          <div class="alumno-sub" style="margin-top:4px;color:#94A3B8">Generado: ${fechaGen}</div>
        </div>
      </div>
      <table>
        <thead><tr>
          <th colspan="2">Materia / Nota</th>
          ${tipo==="anual"?"<th style='text-align:center'>1°T</th><th style='text-align:center'>2°T</th><th style='text-align:center'>3°T</th>":""}
          <th style="text-align:center">Promedio</th>
        </tr></thead>
        <tbody>${filasMaterias||"<tr><td colspan='5' style='text-align:center;color:#94A3B8;padding:20px'>Sin calificaciones registradas.</td></tr>"}</tbody>
      </table>
      ${promedioFinalHTML}
      <div class="footer">Informe generado por EduTrack · ${fechaGen}</div>
      <script>window.onload=function(){window.print();}<\/script>
    </body></html>`);
    w.document.close();
  };

  return (
    <div>
      <div className="sec-title">📄 Informes</div>
      <div className="sec-sub">Generá un PDF de tus calificaciones por trimestre o anual.</div>

      <div className="card" style={{marginBottom:14}}>
        <div style={{fontWeight:600,fontSize:13,color:t.text,marginBottom:12}}>¿Qué informe querés generar?</div>
        <div style={{display:"flex",gap:8,marginBottom:tipo==="trimestre"?12:0,flexWrap:"wrap"}}>
          <button className={`btn ${tipo==="trimestre"?"btn-primary":"btn-ghost"}`} style={{flex:1,minWidth:140}} onClick={()=>setTipo("trimestre")}>
            📋 Por Trimestre
          </button>
          <button className={`btn ${tipo==="anual"?"btn-primary":"btn-ghost"}`} style={{flex:1,minWidth:140}} onClick={()=>setTipo("anual")}>
            📅 Anual completo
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
            🖨️ Generar PDF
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
                        const vt=promedioMat(m.id,t2);
                        return (
                          <span key={t2} style={{fontSize:10,color:t.text4,fontFamily:"'DM Mono',monospace"}}>
                            {["1°T","2°T","3°T"][t2-1]}: <strong style={{color:vt?vt>=7?"#059669":vt>=6?"#D97706":"#DC2626":t.text4}}>{vt?vt.toFixed(1):"—"}</strong>
                          </span>
                        );
                      })}
                    </div>
                  )}
                  <span style={{fontSize:14,fontWeight:800,fontFamily:"'DM Mono',monospace",color:v?v>=7?"#059669":v>=6?"#D97706":"#DC2626":t.text4}}>
                    {v?v.toFixed(1):"—"}
                  </span>
                  <span style={{fontSize:10,color:t.text4}}>({calsM.length} nota{calsM.length!==1?"s":""})</span>
                </div>
              );
            }).filter(Boolean)}
          </div>
          {(()=>{
            const ps=(materias||[]).map(m=>promedioMat(m.id,tipo==="anual"?null:tri)).filter(v=>v!==null);
            const pg=ps.length
              ? tipo==="anual"
                ? ps.reduce((a,b)=>a+b,0)/ps.length
                : Math.ceil(ps.reduce((a,b)=>a+b,0)/ps.length*2)/2
              : null;
            return pg?(
              <div style={{marginTop:10,padding:"10px 14px",background:"#EFF6FF",border:"1.5px solid #BFDBFE",borderRadius:10,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <span style={{fontSize:13,fontWeight:600,color:"#1D4ED8"}}>Promedio General</span>
                <span style={{fontSize:22,fontWeight:800,fontFamily:"'DM Mono',monospace",color:"#1D4ED8"}}>{pg.toFixed(2)}</span>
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
