// Encuentros discretos MID — versión web gratis (Firebase Spark, sin tarjeta)
// ---------------------------------------------------------------------------
// NOTAS IMPORTANTES (leer antes de publicar):
// 1. Auth usa correo+contraseña de Firebase. Para que el usuario solo ponga
//    "nombre de usuario + contraseña", se crea un correo interno
//    <usuario>@encuentros-mid.local que NUNCA se muestra ni se pide.
//    No es un correo real: solo sirve para entrar.
// 2. Sin Cloud Functions (no están en Spark): la aprobación, la Sala y la
//    moderación se controlan con Firestore Rules (firestore.rules).
//    El bloqueo del navegador es solo la vista; las reglas mandan.
// 3. Sin Cloud Storage (no está en Spark): Publicaciones y Sala son SOLO
//    texto. No hay subida de fotos ni videos en esta versión.
// 4. El pago de la Sala ($50/mes) es FUERA de la app. El admin marca a mano
//    en Admin hasta qué fecha tiene acceso cada persona.
// 5. El primer administrador se crea en la pestaña Admin ANTES de compartir
//    la liga. Ver PLAN-PASO-A-PASO.md, paso 5.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, setDoc, getDoc, collection, addDoc, query,
  where, orderBy, limit, onSnapshot, getDocs, updateDoc, deleteDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const app = initializeApp(window.FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);

const IDENTIDADES = ["♀ Mujer","♂ Hombre","♂♂ Gay","♀♀ Lesbiana","⚧ Travesti","👫 Pareja (H-M)","♂⚥ Hombre bisexual","♀⚥ Mujer bisexual"];
const BUSCO = ["Mujeres","Hombres","Gays","Lesbianas","Travestis","Pareja (H-M)","Hombres bisexuales","Mujeres bisexuales","Todos"];

let perfil = null;      // perfil del usuario actual (doc users/{uid})
let esAdmin = false;    // sesión de admin en este navegador

const $ = id => document.getElementById(id);
const msg = t => { $("mensajeAcceso").textContent = t; };
const correoInterno = u => u.trim().toLowerCase().replace(/\s+/g,"") + "@encuentros-mid.local";

// --- Pestañas ---
document.querySelectorAll("#menu button").forEach(b => b.onclick = () => {
  document.querySelectorAll("#menu button").forEach(x => x.classList.remove("activo"));
  b.classList.add("activo");
  document.querySelectorAll(".tab").forEach(t => t.classList.add("oculto"));
  $("tab-" + b.dataset.tab).classList.remove("oculto");
  if (b.dataset.tab === "publicaciones") cargarPublicaciones();
  if (b.dataset.tab === "sala") cargarSala();
  if (b.dataset.tab === "perfil") mostrarPerfil();
  if (b.dataset.tab === "admin") cargarAdmin();
});

// --- Busco (varias opciones, "Todos" solo) ---
$("regBusco").innerHTML = BUSCO.map(o =>
  `<label style="display:block;font-weight:normal"><input type="checkbox" class="busco" value="${o}" style="width:auto"> ${o}</label>`).join("");
document.querySelectorAll(".busco").forEach(c => c.onchange = () => {
  if (c.value === "Todos" && c.checked)
    document.querySelectorAll(".busco").forEach(x => { if (x.value !== "Todos") x.checked = false; });
  if (c.value !== "Todos" && c.checked)
    document.querySelectorAll(".busco").forEach(x => { if (x.value === "Todos") x.checked = false; });
});

window.verSegundaEdad = () => {
  $("segundaEdad").classList.toggle("oculto", $("regSoy").value !== "👫 Pareja (H-M)");
};
window.mostrarRegistro = () => { $("formLogin").classList.add("oculto"); $("formRegistro").classList.remove("oculto"); };
window.mostrarLogin = () => { $("formRegistro").classList.add("oculto"); $("formLogin").classList.remove("oculto"); };

// --- Registro: una sola vez, queda pendiente ---
window.registrarme = async () => {
  const usuario = $("regUsuario").value.trim();
  const clave = $("regClave").value;
  const edad = parseInt($("regEdad").value, 10);
  const edad2 = $("regEdad2").value ? parseInt($("regEdad2").value, 10) : null;
  const soy = $("regSoy").value;
  const busco = [...document.querySelectorAll(".busco:checked")].map(x => x.value);
  if (!usuario || clave.length < 6) return msg("Pon un nombre de usuario y una contraseña de mínimo 6 caracteres.");
  if (!edad || edad < 18 || (soy === "👫 Pareja (H-M)" && (!edad2 || edad2 < 18)))
    return msg("Debes tener 18 años o más (las dos edades, si es pareja).");
  if (!soy) return msg("Elige qué eres en Soy.");
  if (!busco.length) return msg("Marca al menos una opción en Busco.");
  if (!$("regAcepto").checked) return msg("Tienes que marcar “Acepto las reglas”.");
  try {
    const existe = await getDoc(doc(db, "usernames", usuario.toLowerCase()));
    if (existe.exists()) return msg("Ese nombre de usuario ya está en uso. Elige otro.");
    const cred = await createUserWithEmailAndPassword(auth, correoInterno(usuario), clave);
    const uid = cred.user.uid;
    await setDoc(doc(db, "usernames", usuario.toLowerCase()), { uid, username: usuario });
    await setDoc(doc(db, "users", uid), {
      username: usuario, age: edad, age2: edad2, identity: soy, seeking: busco,
      colonia: $("regColonia").value.trim(), gustos: $("regGustos").value.trim(),
      status: "pending", roomPaid: false, roomAccessUntil: null, createdAt: serverTimestamp()
    });
    msg("Registro enviado. Tu cuenta está pendiente: el administrador tiene que darte el visto bueno. Vuelve a entrar con tu usuario y contraseña cuando te aprueben.");
  } catch (e) { msg("No se pudo registrar: " + e.message); }
};

// --- Login: al día siguiente, sin registrarse de nuevo ---
window.entrar = async () => {
  const usuario = $("loginUsuario").value.trim();
  const clave = $("loginClave").value;
  if (!usuario || !clave) return msg("Pon tu usuario y tu contraseña.");
  try {
    await signInWithEmailAndPassword(auth, correoInterno(usuario), clave);
  } catch (e) { msg("Nombre de usuario o contraseña incorrectos."); }
};
window.cerrarSesion = () => signOut(auth);

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    perfil = null;
    $("pantallaAcceso").classList.remove("oculto");
    document.querySelectorAll(".tab").forEach(t => t.classList.add("oculto"));
    return;
  }
  const snap = await getDoc(doc(db, "users", user.uid));
  perfil = snap.exists() ? { uid: user.uid, ...snap.data() } : null;
  if (!perfil) { msg("Tu perfil no se encontró. Regístrate de nuevo."); return; }
  if (perfil.status !== "approved") {
    msg("Tu cuenta está pendiente de aprobación. Todavía no puedes entrar: el administrador tiene que darte el visto bueno.");
    $("pantallaAcceso").classList.remove("oculto");
    document.querySelectorAll(".tab").forEach(t => t.classList.add("oculto"));
    return;
  }
  $("pantallaAcceso").classList.add("oculto");
  $("tab-inicio").classList.remove("oculto");
});

// --- Sala: acceso vigente o bloqueada ---
function salaVigente() {
  if (!perfil || !perfil.roomPaid) return false;
  if (!perfil.roomAccessUntil) return true; // activación manual sin fecha = sin límite
  return perfil.roomAccessUntil.toDate() >= new Date(new Date().toDateString());
}
function cargarSala() {
  if (!perfil) return;
  if (!salaVigente()) {
    $("salaAbierta").classList.add("oculto");
    $("salaBloqueada").classList.remove("oculto");
    const vencido = perfil && perfil.roomPaid;
    $("salaBloqueada").innerHTML = `<h3>La Sala es de pago: $${window.SALA_PRECIO_MENSUAL || 50} al mes</h3>
      <p>${vencido ? "<strong>Tu acceso a la Sala ya venció.</strong><br>" : ""}Para entrar a la Sala, transfiere $${window.SALA_PRECIO_MENSUAL || 50} a esta cuenta:</p>
      <p style="font-size:1.3em;font-weight:bold;word-break:break-all">728969000176758227</p>
      <p>Banco: <strong>Spin by OXXO</strong></p>
      <button class="secundario" onclick="navigator.clipboard&&navigator.clipboard.writeText('728969000176758227');this.textContent='✓ Número copiado'">Copiar número de cuenta</button>
      <p>Después de pagar, avísale al administrador desde Inicio, en “Contactar al administrador”, con tu nombre de usuario. El administrador activa tu acceso. Sin pago no se ven ni se escriben mensajes en la Sala.</p>`;
    return;
  }
  $("salaBloqueada").classList.add("oculto");
  $("salaAbierta").classList.remove("oculto");
  const q = query(collection(db, "salaMessages"), orderBy("createdAt", "asc"), limit(100));
  onSnapshot(q, s => {
    $("listaSala").innerHTML = s.docs.map(d => {
      const m = d.data();
      return `<div class="tarjeta">${m.foto1?`<img src="${m.foto1}" style="width:44px;height:44px;object-fit:cover;border-radius:50%;vertical-align:middle"> `:""}<strong>${m.username || "Usuario"}</strong> <span class="muted">${m.identity || ""} · ${m.age || ""} años</span><br>${m.texto || ""}${m.fotoSala?`<br><img src="${m.fotoSala}" style="max-width:100%;border-radius:10px;margin-top:6px">`:""}</div>`;
    }).join("") || "<p class='muted'>La Sala está vacía. Sé la primera persona en escribir.</p>";
  });
}
window.enviarSala = async () => {
  const texto = $("salaTexto").value.trim();
  const archivo = $("salaFoto").files && $("salaFoto").files[0];
  if ((!texto && !archivo) || !salaVigente()) return;
  let fotoSala = null;
  if (archivo) {
    fotoSala = await new Promise(res => {
      const img = new Image();
      img.onload = () => {
        const max = 800, escala = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * escala); canvas.height = Math.round(img.height * escala);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        res(canvas.toDataURL("image/jpeg", 0.7));
      };
      img.src = URL.createObjectURL(archivo);
    });
    if (fotoSala.length > 700000) return alert("Esa foto quedó muy pesada. Prueba con otra.");
  }
  await addDoc(collection(db, "salaMessages"), {
    texto, fotoSala, authorUid: perfil.uid, username: perfil.username, foto1: perfil.foto1 || null,
    identity: perfil.identity, age: perfil.age, createdAt: serverTimestamp()
  });
  $("salaTexto").value = ""; $("salaFoto").value = "";
};

// --- Publicaciones (solo texto) ---
function cargarPublicaciones() {
  if (!perfil) return;
  const q = query(collection(db, "publications"), orderBy("createdAt", "desc"), limit(50));
  onSnapshot(q, s => {
    $("listaPublicaciones").innerHTML = s.docs.map(d => {
      const p = d.data();
      return `<div class="tarjeta">${[p.foto1,p.foto2].filter(Boolean).map(f=>`<img src="${f}" style="width:80px;height:80px;object-fit:cover;border-radius:10px;margin:2px">`).join("")}<br><strong>${p.titulo || ""}</strong><br>
        <span class="muted">${p.username || ""} · ${p.identity || ""} · ${p.age || ""} años · ${p.colonia || ""}</span>
        <p>${p.texto || ""}</p>
        <span class="muted">Gustos: ${p.gustos || ""} · Busco: ${(p.seeking || []).join(", ")}</span></div>`;
    }).join("") || "<p class='muted'>Todavía no hay publicaciones.</p>";
  });
}
window.publicar = async () => {
  const titulo = $("pubTitulo").value.trim(), texto = $("pubTexto").value.trim();
  if (!titulo || !texto) return alert("Pon título y relato.");
  await addDoc(collection(db, "publications"), {
    titulo, texto, authorUid: perfil.uid, username: perfil.username, foto1: perfil.foto1 || null, foto2: perfil.foto2 || null,
    identity: perfil.identity, age: perfil.age, colonia: perfil.colonia,
    gustos: perfil.gustos, seeking: perfil.seeking, status: "active", createdAt: serverTimestamp()
  });
  $("pubTitulo").value = ""; $("pubTexto").value = "";
};

// --- Mensaje al administrador ---
window.enviarMensajeAdmin = async () => {
  const texto = $("msgAdmin").value.trim();
  if (!texto || !perfil) return;
  await addDoc(collection(db, "adminMessages"), {
    texto, authorUid: perfil.uid, username: perfil.username, foto1: perfil.foto1 || null,
    identity: perfil.identity, age: perfil.age, createdAt: serverTimestamp()
  });
  $("msgAdmin").value = "";
  alert("Mensaje enviado al administrador.");
};

// --- Mi perfil (sin nombre real) ---
function mostrarPerfil() {
  if (!perfil) return;
  const edades = perfil.age2 ? `${perfil.age} y ${perfil.age2}` : `${perfil.age}`;
  $("miPerfil").innerHTML = `<p><strong>Nombre de usuario:</strong> ${perfil.username}</p>
    <p><strong>Edad:</strong> ${edades} · <strong>Soy:</strong> ${perfil.identity}</p>
    <p><strong>Busco:</strong> ${(perfil.seeking || []).join(", ")}</p>
    <p><strong>Colonia:</strong> ${perfil.colonia || ""}</p>
    <p><strong>Tus gustos:</strong> ${perfil.gustos || ""}</p>
    <p><strong>Sala:</strong> ${salaVigente() ? "Activada" : (perfil.roomPaid ? "Acceso vencido" : "Sin acceso a la Sala")}</p>
    <p><strong>Estado:</strong> ${perfil.status === "approved" ? "Aprobado" : "Pendiente de aprobación"}</p>`;
  const fotosHtml = [perfil.foto1, perfil.foto2].filter(Boolean).map(f=>`<img src="${f}" style="width:110px;height:110px;object-fit:cover;border-radius:10px;margin:4px">`).join("");
  $("misFotos").innerHTML = fotosHtml || "<p class='muted'>Todavía no tienes fotos.</p>";
  $("perfilPublico").innerHTML = `<div class="tarjeta">${fotosHtml}<br><strong>${perfil.username}</strong> · ${perfil.identity}<br>
    Edades: ${edades}<br>Gustos: ${perfil.gustos || ""}<br>Busco: ${(perfil.seeking || []).join(", ")}</div>
    <p class="muted">El público solo ve esto. Tu nombre real no se pide ni se muestra.</p>`;
}

// --- Fotos de perfil (máximo 2, comprimidas) ---
window.subirFoto = async (num, input) => {
  const archivo = input.files && input.files[0];
  if (!archivo || !perfil) return;
  const img = new Image();
  img.onload = async () => {
    const max = 400, escala = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * escala); canvas.height = Math.round(img.height * escala);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    const datos = canvas.toDataURL("image/jpeg", 0.7);
    if (datos.length > 450000) return alert("Esa foto quedó muy pesada. Prueba con otra.");
    await updateDoc(doc(db, "users", perfil.uid), { ["foto" + num]: datos });
    perfil["foto" + num] = datos; mostrarPerfil();
    alert("Foto " + num + " guardada.");
  };
  img.src = URL.createObjectURL(archivo);
};
window.quitarFoto = async (num) => {
  if (!perfil) return;
  await updateDoc(doc(db, "users", perfil.uid), { ["foto" + num]: null });
  perfil["foto" + num] = null; mostrarPerfil();
};

// --- Admin ---
async function sha256(texto) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}
async function cargarAdmin() {
  const caja = $("adminContenido");
  if (!perfil) { caja.innerHTML = "<p>Primero inicia sesión.</p>"; return; }
  const adminSnap = await getDoc(doc(db, "settings", "admin"));
  if (!adminSnap.exists()) {
    caja.innerHTML = `<p><strong>Primera vez:</strong> crea tu código de administrador (mínimo 4 caracteres). Hazlo antes de compartir la liga.</p>
      <input id="nuevoCodigoAdmin" type="password" placeholder="Crea tu código de administrador">
      <label style="font-weight:normal"><input type="checkbox" style="width:auto" onchange="document.getElementById('nuevoCodigoAdmin').type=this.checked?'text':'password'"> Visualizar contraseña</label>
      <button class="accion" onclick="crearAdmin()">Crear código de administrador</button>`;
    window.crearAdmin = async () => {
      const codigo = $("nuevoCodigoAdmin").value;
      if (!codigo || codigo.length < 4) return alert("El código debe tener mínimo 4 caracteres.");
      await setDoc(doc(db, "settings", "admin"), { adminUid: perfil.uid, codeHash: await sha256(codigo), createdAt: serverTimestamp() });
      alert("Código creado. Guárdalo solo tú.");
      cargarAdmin();
    };
    return;
  }
  if (!esAdmin) {
    caja.innerHTML = `<p>Panel protegido. Pon tu código de administrador:</p>
      <input id="codigoAdmin" type="password" placeholder="Código de administrador">
      <label style="font-weight:normal"><input type="checkbox" style="width:auto" onchange="document.getElementById('codigoAdmin').type=this.checked?'text':'password'"> Visualizar contraseña</label>
      <button class="accion" onclick="abrirAdmin()">Entrar al panel</button>`;
    window.abrirAdmin = async () => {
      const hash = await sha256($("codigoAdmin").value);
      if (hash === adminSnap.data().codeHash && adminSnap.data().adminUid === perfil.uid) {
        esAdmin = true; sessionStorage.setItem("mid-admin", "1"); cargarAdmin();
      } else alert("Código incorrecto.");
    };
    return;
  }
  // Panel: pendientes + perfiles + pagos
  const snap = await getDocs(query(collection(db, "users"), orderBy("createdAt", "desc"), limit(100)));
  const perfiles = snap.docs.map(d => ({ uid: d.id, ...d.data() }));
  const pendientes = perfiles.filter(p => p.status === "pending");
  caja.innerHTML = `
    <h3>Registros pendientes de aprobación (${pendientes.length})</h3>
    ${pendientes.map(p => `<div class="tarjeta"><strong>${p.username}</strong> · ${p.identity} · ${p.age} años · ${p.colonia || ""}
      <br>Busco: ${(p.seeking || []).join(", ")} · Gustos: ${p.gustos || ""}
      <br><button class="secundario" onclick="aprobar('${p.uid}')">Dar visto bueno (aprobar)</button>
      <button class="secundario" onclick="rechazar('${p.uid}')">Rechazar / eliminar</button></div>`).join("") || "<p>No hay pendientes.</p>"}
    <h3>Perfiles (${perfiles.length})</h3>
    ${perfiles.map(p => `<div class="tarjeta"><strong>${p.username}</strong> · ${p.status} · Sala: ${p.roomPaid ? "pagada" : "sin acceso"}
      <br><label>Acceso a la Sala hasta (fecha):</label>
      <input type="date" id="hasta-${p.uid}">
      <button class="secundario" onclick="activarSala('${p.uid}')">Activar Sala hasta esa fecha</button>
      <button class="secundario" onclick="quitarSala('${p.uid}')">Quitar acceso a la Sala</button></div>`).join("")}
    <button class="secundario" onclick="sessionStorage.removeItem('mid-admin');esAdmin=false;cargarAdmin()">Cerrar panel</button>`;
  window.aprobar = async uid => { await updateDoc(doc(db, "users", uid), { status: "approved" }); cargarAdmin(); };
  window.rechazar = async uid => { await deleteDoc(doc(db, "users", uid)); cargarAdmin(); };
  window.activarSala = async uid => {
    const fecha = document.getElementById("hasta-" + uid).value;
    if (!fecha) return alert("Pon una fecha hasta la que tiene acceso.");
    await updateDoc(doc(db, "users", uid), { roomPaid: true, roomAccessUntil: new Date(fecha + "T23:59:59") });
    await addDoc(collection(db, "roomPayments"), { uid, amount: window.SALA_PRECIO_MENSUAL || 50, until: fecha, createdAt: serverTimestamp() });
    cargarAdmin();
  };
  window.quitarSala = async uid => { await updateDoc(doc(db, "users", uid), { roomPaid: false, roomAccessUntil: null }); cargarAdmin(); };
}
if (sessionStorage.getItem("mid-admin") === "1") esAdmin = true;
