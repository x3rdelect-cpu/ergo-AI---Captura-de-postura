
const URL_MODELO = "./my_model/";

const UMBRAL = 0.8;
const TIEMPO_ALERTA = 3000;
const SIZE = 400;

let model;
let webcam;
let ctx;

let activo = false;
let animationId;
let sesion = 0;

let alertas = 0;
let enMalaPostura = false;
let inicioMalaPostura = null;

// Identificar las clases del modelo

function normalizar(nombre) {

    const clase = nombre.toLowerCase().trim();

    if (clase.includes("correcta")) return "correcta";
    if (clase.includes("mala")) return "mala";
    if (clase.includes("ausente")) return "ausente";

    return "";
}

// Iniciar o detener el monitoreo

async function alternarMonitoreo() {

    if (activo) {
        detener();
    } else {
        await iniciar();
    }
}

async function iniciar() {

    const boton = document.getElementById("btnIniciar");

    boton.disabled = true;

    actualizarModelo("Cargando modelo...", false);

    try {

        if (!model) {

            model = await tmPose.load(
                URL_MODELO + "model.json",
                URL_MODELO + "metadata.json"
            );
        }

        webcam = new tmPose.Webcam(SIZE, SIZE, true);

        await webcam.setup();
        await webcam.play();

        const canvas = document.getElementById("canvas");

        canvas.width = SIZE;
        canvas.height = SIZE;

        ctx = canvas.getContext("2d");

        document.getElementById("placeholder").hidden = true;

        activo = true;

        const idSesion = ++sesion;

        boton.textContent = "Detener monitoreo";

        actualizarModelo("Modelo activo", true);

        actualizarEstado(
            "Analizando postura",
            "Colócate frente a la cámara.",
            ""
        );

        animationId = requestAnimationFrame(
            () => loop(idSesion)
        );

    } catch (error) {

        mostrarError(error);

    } finally {

        boton.disabled = false;
    }
}

// Actualización continua

async function loop(idSesion) {

    if (!activo || idSesion !== sesion) return;

    try {

        webcam.update();

        // Extraer características mediante PoseNet

        const { pose, posenetOutput } =
            await model.estimatePose(webcam.canvas);

        if (!activo || idSesion !== sesion) return;

        // Clasificar la postura

        const predicciones =
            await model.predict(posenetOutput);

        if (!activo || idSesion !== sesion) return;

        mostrarPredicciones(predicciones);

        dibujarEsqueleto(pose);

        animationId = requestAnimationFrame(
            () => loop(idSesion)
        );

    } catch (error) {

        if (idSesion === sesion) {
            mostrarError(error);
        }
    }
}

// Actualizar probabilidades

function mostrarPredicciones(predicciones) {

    for (const prediccion of predicciones) {

        const clase = normalizar(prediccion.className);

        if (!clase) continue;

        const porcentaje = prediccion.probability * 100;

        document.getElementById(
            "bar-" + clase
        ).style.width = porcentaje + "%";

        document.getElementById(
            "percent-" + clase
        ).textContent = porcentaje.toFixed(2) + "%";
    }

    const mejor = predicciones.reduce((a, b) =>
        a.probability > b.probability ? a : b
    );

    const clase = normalizar(mejor.className);

    evaluarPostura(clase, mejor.probability);
}

// Evaluar postura y temporizador

function evaluarPostura(clase, confianza) {

    if (clase === "mala" && confianza >= UMBRAL) {

        if (inicioMalaPostura === null) {

            inicioMalaPostura = performance.now();
        }

        const transcurrido =
            performance.now() - inicioMalaPostura;

        if (transcurrido >= TIEMPO_ALERTA) {

            actualizarEstado(
                "Corrige tu postura",
                "Alinea tu espalda y relaja los hombros.",
                "mala"
            );

            ocultarTemporizador();

            if (!enMalaPostura) {

                alertas++;

                document.getElementById(
                    "contadorAlertas"
                ).textContent = String(alertas).padStart(2, "0");

                enMalaPostura = true;

                reproducirAlerta();
            }

        } else {

            actualizarEstado(
                "Verificando postura",
                "Comprobando si necesitas corregirla.",
                "verificando"
            );

            mostrarTemporizador(transcurrido);
        }

        return;
    }

    inicioMalaPostura = null;
    ocultarTemporizador();

    if (clase === "correcta" && confianza >= UMBRAL) {

        enMalaPostura = false;

        actualizarEstado(
            "Postura correcta",
            "Mantén tu postura actual.",
            "correcta"
        );

    } else if (clase === "ausente" && confianza >= UMBRAL) {

        enMalaPostura = false;

        actualizarEstado(
            "En pausa",
            "Usuario fuera del encuadre.",
            "ausente"
        );

    } else {

        actualizarEstado(
            "Postura no concluyente",
            "Ajusta tu posición frente a la cámara.",
            "verificando"
        );
    }
}

// Control del semáforo

function actualizarEstado(titulo, descripcion, estado) {

    document.getElementById("estado").textContent = titulo;

    document.getElementById(
        "descripcion"
    ).textContent = descripcion;

    document.getElementById(
        "statePanel"
    ).className = "panel state-panel " + estado;

    document.getElementById("luzRoja")
        .classList.toggle("active", estado === "mala");

    document.getElementById("luzVerde")
        .classList.toggle("active", estado === "correcta");

    document.getElementById("luzAmarilla")
        .classList.toggle(
            "active",
            estado === "ausente" || estado === "verificando"
        );
}

// Temporizador de tres segundos

function mostrarTemporizador(transcurrido) {

    const porcentaje = Math.min(
        transcurrido / TIEMPO_ALERTA * 100,
        100
    );

    document.getElementById("timerBox").hidden = false;

    document.getElementById(
        "timerBar"
    ).style.width = porcentaje + "%";

    document.getElementById(
        "temporizador"
    ).textContent =
        (transcurrido / 1000).toFixed(1) +
        " / 3.0 segundos";
}

function ocultarTemporizador() {

    document.getElementById("timerBox").hidden = true;

    document.getElementById("timerBar").style.width = "0%";
}

// Dibujar cámara y puntos corporales

function dibujarEsqueleto(pose) {

    ctx.clearRect(0, 0, SIZE, SIZE);

    ctx.drawImage(
        webcam.canvas,
        0, 0,
        SIZE, SIZE
    );

    if (pose) {

        const minConfianza = 0.5;

        tmPose.drawKeypoints(
            pose.keypoints,
            minConfianza,
            ctx
        );

        tmPose.drawSkeleton(
            pose.keypoints,
            minConfianza,
            ctx
        );
    }
}

// Alerta mediante voz

function reproducirAlerta() {

    if (!document.getElementById("alertaVoz").checked) {
        return;
    }

    if ("speechSynthesis" in window) {

        speechSynthesis.cancel();

        const mensaje = new SpeechSynthesisUtterance(
            "Corrige tu postura"
        );

        mensaje.lang = "es-PE";
        mensaje.rate = 0.9;

        speechSynthesis.speak(mensaje);
    }
}

document.getElementById("alertaVoz")
    .addEventListener("change", (event) => {

        if (!event.target.checked && "speechSynthesis" in window) {
            speechSynthesis.cancel();
        }
    });

// Estado del modelo

function actualizarModelo(texto, encendido) {

    document.getElementById(
        "estadoModelo"
    ).textContent = texto;

    document.getElementById("status-dot")
        .classList.toggle("active", encendido);

    const live = document.getElementById("live");

    live.textContent = encendido ? "EN VIVO" : "OFFLINE";

    live.classList.toggle("active", encendido);
}

// Detener monitoreo

function detener() {

    activo = false;
    sesion++;

    cancelAnimationFrame(animationId);

    if (webcam) {
        webcam.stop();
        webcam = null;
    }

    if ("speechSynthesis" in window) {
        speechSynthesis.cancel();
    }

    if (ctx) {
        ctx.clearRect(0, 0, SIZE, SIZE);
    }

    inicioMalaPostura = null;
    enMalaPostura = false;

    document.getElementById("placeholder").hidden = false;

    document.getElementById(
        "btnIniciar"
    ).textContent = "Iniciar monitoreo";

    for (const clase of ["correcta", "mala", "ausente"]) {

        document.getElementById(
            "bar-" + clase
        ).style.width = "0%";

        document.getElementById(
            "percent-" + clase
        ).textContent = "0.00%";
    }

    ocultarTemporizador();

    actualizarEstado(
        "Sin monitoreo",
        "Inicia la cámara para comenzar.",
        ""
    );

    actualizarModelo("Modelo inactivo", false);
}

// Control de errores

function mostrarError(error) {

    console.error(error);

    detener();

    actualizarEstado(
        "Error de ejecución",
        "Comprueba la cámara y los archivos del modelo.",
        ""
    );

    actualizarModelo("Error del modelo", false);
}

window.addEventListener("pagehide", detener);
