export type LegalTable = {
  headers: string[];
  rows: string[][];
};

export type LegalSection = {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  table?: LegalTable;
};

export type LegalDoc = {
  slug: string;
  title: string;
  kicker: string;
  intro: string;
  updated?: string; // fecha de última actualización
  version?: string; // versión del documento (aviso de privacidad)
  sections: LegalSection[];
};

/** Slugs antiguos → canónicos (redirección 308 en /legal/[slug]). */
export const LEGAL_SLUG_ALIASES: Record<string, string> = {
  "aviso-de-privacidad": "privacidad",
  "terminos-y-condiciones": "terminos",
  entrega: "envios",
};

export const LEGAL_DOCS: LegalDoc[] = [
  {
    slug: "privacidad",
    title: "Aviso de Privacidad",
    kicker: "Tus datos, protegidos",
    intro:
      "F&U Perfumes es responsable del tratamiento de tus datos personales, conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP) y, cuando aplique, al RGPD de la Unión Europea. Este aviso — versión 1.0 — explica de forma clara qué datos recogemos, para qué, con quién los compartimos y cómo ejercer tus derechos ARCO en menos de 72 horas.",
    updated: "MMXXVI · última actualización",
    version: "1.0",
    sections: [
      {
        heading: "Responsable del tratamiento",
        paragraphs: [
          "F&U Perfumes («F&U»), proveedor y distribuidor de fragancias originales de perfumería selectiva con domicilio en México. Contacto para privacidad: atencion@fuperfumes.com. Publicamos este aviso en conformidad con los artículos 8 a 16 y 21 de la LFPDPPP.",
        ],
      },
      {
        heading: "Datos personales que recolectamos",
        bullets: [
          "Datos de identificación: nombre completo, correo electrónico y número de teléfono, cuando creas una cuenta, registras un encargo o te suscribes al boletín.",
          "Datos de pedido: artículos reservados, importe, forma de pago declarada, referencia de pedido y estado de preparación.",
          "Datos técnicos: dirección IP (registrada en los logs de seguridad y en los consentimientos), tipo de navegador y cookies — descritos en detalle en la Política de Cookies.",
          "Datos fiscales: únicamente el RFC y razón social que nos proporciones al solicitar una factura.",
        ],
      },
      {
        heading: "Datos sensibles",
        paragraphs: [
          "NO recolectamos datos personales sensibles: salud, religión, afiliación sindical, opiniones políticas, origen racial o étnico, orientación sexual ni datos biométricos. Si en algún mensaje libre (notas de pedido) nos haces llegar datos de este tipo, los eliminamos y no se usan para ningún fin.",
        ],
      },
      {
        heading: "Finalidades primarias (necesarias para el servicio)",
        bullets: [
          "Gestionar tu cuenta y tus reservas por encargo: preparación, estado y entrega personal (recogida con cita).",
          "Atender solicitudes de información, atención al cliente y facturación.",
          "Registrar y conservar las transacciones conforme a las obligaciones fiscales mexicanas (7 años).",
          "Seguridad del sitio: prevención de fraude y abuso (limitación de peticiones, auditoría de acciones).",
        ],
      },
      {
        heading: "Finalidades secundarias (opcionales, solo con tu consentimiento)",
        bullets: [
          "Marketing: envío de promociones, lanzamientos y campañas de F&U.",
          "Boletín «Círculo F&U»: newsletter con novedades — con doble opt-in (confirmas tu correo en un enlace).",
          "Análisis de comportamiento: métricas agregadas de navegación para mejorar la tienda, solo si aceptas las cookies analíticas.",
          "Puedes autorizarlas al crear tu cuenta, en el banner de cookies, o posteriormente desde tu cuenta. Puedes revocarlas en cualquier momento con el mismo acceso.",
        ],
      },
      {
        heading: "Terceros con quienes compartimos tus datos",
        paragraphs: [
          "No vendemos, alquilamos ni cedemos tus datos personales. Solo los compartimos con proveedores estrictamente necesarios para operar el servicio, bajo contrato de encargado del tratamiento.",
          "Los proveedores extranjeros operan bajo cláusulas de transferencia y cifrado en tránsito (TLS) y en reposo. Ningún tercero recibe acceso a tus datos para sus propios fines.",
        ],
        table: {
          headers: ["Tercero", "Servicio", "Datos compartidos", "Ubicación"],
          rows: [
            ["Supabase (infraestructura AWS)", "Base de datos gestionada (PostgreSQL)", "Datos de cuenta, pedidos, consentimientos y auditoría", "AWS us-west-2 (EE. UU.)"],
            ["Resend", "Envío de correos transaccionales (confirmaciones y avisos)", "Correo electrónico y nombre", "EE. UU."],
            ["Cloudflare", "Turnstile: protección anti-bot en formularios (solo si se activan las claves)", "Token de verificación, no datos personales", "Red global"],
            ["Autoridades fiscales mexicanas", "Cumplimiento de obligaciones legales (facturación CFDI)", "Datos fiscales de cada comprobante", "México"],
          ],
        },
      },
      {
        heading: "Derechos ARCO y mecanismo para ejercerlos",
        paragraphs: [
          "Puedes ejercer tus derechos de Acceso, Rectificación, Cancelación y Oposición (ARCO) en cualquier momento, por dos medios equivalentes:",
          "Ambos canales generan un registro con fecha y hora en nuestra bitácora de solicitudes. Compromiso de respuesta: máximo 72 horas naturales (LFPDPPP Art. 28 permite hasta 20 días hábiles — nosotros respondemos más rápido). Las solicitudes de acceso se entregan en formato JSON legible; la cancelación aplica en el acto y la anonimización definitiva ocurre a los 90 días.",
        ],
        bullets: [
          "Mecanismo digital (recomendado): inicia sesión en tu cuenta → sección «Privacidad · derechos ARCO». Desde ahí descargas tus datos en JSON (acceso), rectificas nombre/teléfono/correo, te opones al marketing y cancelas tu cuenta.",
          "Medio físico/electrónico: escribe a atencion@fuperfumes.com con el asunto «Solicitud ARCO», indicando el derecho que ejercitas y los datos de tu cuenta.",
        ],
      },
      {
        heading: "Conservación y limitación del tratamiento",
        table: {
          headers: ["Dato", "Plazo", "Base"],
          rows: [
            ["Pedidos y comprobantes", "7 años", "Obligación fiscal (CFF, México)"],
            ["Bitácora de seguridad (audit logs)", "2 años", "Seguridad y defensa jurídica"],
            ["Sesiones activas", "Máximo 30 días", "Funcionalidad; revocables al cerrar sesión"],
            ["Suscriptores del boletín sin actividad", "24 meses → pedimos consentimiento de nuevo", "Minimización de datos"],
            ["Cuenta cancelada (ARCO)", "90 días bloqueada → anonimización", "Posibilidad de retractación"],
          ],
        },
      },
      {
        heading: "Cambios a este aviso",
        paragraphs: [
          "La versión vigente y su fecha siempre están al final de esta página. Los cambios materiales (nuevas finalidades, nuevos terceros) se te notificarán mediante un aviso destacado en el sitio y, cuando el cambio afecte finalidades secundarias, pediremos tu consentimiento de nuevo antes de tratarlos. La versión anterior se conserva en nuestro registro interno.",
        ],
        table: {
          headers: ["Versión", "Fecha", "Cambio"],
          rows: [
            ["1.0", "MMXXVI", "Versión inicial conforme a LFPDPPP Art. 8-16 con sistema ARCO digital"],
          ],
        },
      },
      {
        heading: "Cookies",
        paragraphs: [
          "El uso de cookies y almacenamiento local está descrito cookie por cookie en la Política de Cookies. Las esenciales son estrictamente necesarias; analíticas y marketing requieren tu consentimiento explícito y puedes rechazarlas sin perder acceso a la tienda.",
        ],
      },
    ],
  },
  {
    slug: "terminos",
    title: "Términos & Condiciones",
    kicker: "Las reglas de la casa",
    intro:
      "Estas condiciones regulan la compra por encargo, la reserva y la entrega personal de las piezas F&U. Se rigen por las leyes de los Estados Unidos Mexicanos, incluida la Ley Federal de Protección al Consumidor (LFPC) y su interpretación por PROFECO. Al realizar una reserva, aceptas estos términos.",
    updated: "MMXXVI · última actualización",
    sections: [
      {
        heading: "1. Modelo por encargo",
        paragraphs: [
          "Cada fragancia original se reserva por encargo después de recibir tu solicitud, con una anticipación de aproximadamente 2 semanas para asegurar su disponibilidad. No manejamos inventario inmediato: cada unidad es una fragancia original sellada de marcas de perfumería selectiva, conforme al catálogo vigente de F&U.",
        ],
      },
      {
        heading: "2. Reserva y confirmación",
        bullets: [
          "La reserva se registra en línea y queda sujeta a confirmación de F&U en menos de 24 horas.",
          "Recibirás una referencia única (formato FU-XXXXXX) para consultar el estado de tu pedido.",
          "El pago se realiza en dos partes: un anticipo mínimo del 50% del total al confirmar la reserva (transferencia bancaria) y el 50% restante al momento de la entrega personal. No procesamos cargos en línea: nunca te pediremos claves bancarias en el sitio.",
        ],
      },
      {
        heading: "3. Precios y formas de pago",
        bullets: [
          "Los precios están en pesos mexicanos (MXN) e incluyen impuestos donde aplique.",
          "Toda reserva requiere un anticipo mínimo del 50% del total (sin excepciones) para confirmarse con nuestro proveedor; el 50% restante se liquida al momento de la entrega personal.",
          "Ofertas y kits aplican a lotes limitados mientras duren; F&U confirma disponibilidad al momento de la reserva.",
        ],
      },
      {
        heading: "4. Cancelaciones y retractación",
        bullets: [
          "Puedes cancelar sin costo mientras tu reserva aún no se haya confirmado con nuestro proveedor: escríbenos con tu referencia FU-XXXXXX.",
          "Una vez confirmada la reserva, ya no es reembolsable por tratarse de un pedido gestionado a tu nombre conforme a especificaciones (LFPC, Art. 56 — servicios ya prestados / bienes a medida).",
          "Si F&U no puede cumplir el plazo estimado, puedes cancelar con reembolso íntegro.",
        ],
      },
      {
        heading: "5. Entrega personal, sin envíos",
        paragraphs: [
          "F&U no realiza envíos por paquetería. La entrega es personal mediante recogida con cita previa en nuestro punto de entrega, coordinada con el equipo. Consulta la Política de Entrega (/legal/envios) para plazos, horarios y condiciones de recogida.",
        ],
      },
      {
        heading: "6. Derechos del consumidor",
        bullets: [
          "Garantía por defectos de fabricación respaldada por la marca: 30 días naturales desde la entrega (ver Política de Devoluciones).",
          "Puedes solicitar factura CFDI con tus datos fiscales (ver Facturación).",
          "Dudas y reclamaciones: atencion@fuperfumes.com. Si no hay acuerdo, puedes acudir a PROFECO (proteccion@profeco.gob.mx).",
        ],
      },
      {
        heading: "7. Propiedad intelectual y uso del sitio",
        bullets: [
          "Los nombres, fotografías, textos y diseños de este sitio son propiedad de F&U Perfumes y no pueden reproducirse sin autorización escrita. Las fragancias comercializadas son marcas de sus respectivos titulares.",
          "Cuentas: eres responsable de la confidencialidad de tus credenciales. Las cuentas que vulneren estos términos pueden bloquearse (ver cláusula 8).",
        ],
      },
      {
        heading: "8. Bloqueo de cuentas",
        paragraphs: [
          "F&U puede bloquear temporalmente una cuenta que incurra en fraude, intentos de abuso del sistema, devoluciones fraudulentas o conducta contraria a estos términos, informando el motivo. El titular puede solicitar revisión escribiendo a atencion@fuperfumes.com.",
        ],
      },
      {
        heading: "9. Ley aplicable y jurisdicción",
        paragraphs: [
          "Estos términos se interpretan bajo las leyes de México. Para cualquier controversia, las partes se someten a los tribunales competentes de la Ciudad de México, salvo fuero del consumidor conforme a la LFPC.",
        ],
      },
    ],
  },
  {
    slug: "envios",
    title: "Política de Entrega",
    kicker: "Por encargo · sin envíos",
    intro:
      "F&U es una casa por encargo: no hay envíos ni paquetería. Cada fragancia original llega a tus manos de forma personal — esta política explica el proceso completo, sus tiempos y las condiciones de recogida.",
    updated: "MMXXVI · última actualización",
    sections: [
      {
        heading: "1. Tiempo de preparación",
        bullets: [
          "Reserva con ~2 semanas de anticipación: confirmamos tu fragancia original con nuestro proveedor y la preparamos para tu recogida.",
          "El plazo corre a partir de la confirmación de la reserva (y del pago, cuando aplique).",
          "Te avisamos por teléfono o correo en cuanto tu pieza esté lista para coordinar la entrega.",
        ],
      },
      {
        heading: "2. Entrega personal · recogida con cita",
        bullets: [
          "Recogida con cita previa de lunes a sábado, de 10:00 a 19:00.",
          "Trae tu referencia FU-XXXXXX y una identificación oficial.",
          "Puedes elegir recogerla tú o autorizar a una tercera persona al registrar la reserva (deberá presentar su identificación).",
        ],
      },
      {
        heading: "3. ¿Por qué no hacemos envíos?",
        paragraphs: [
          "No ofrecemos envíos a domicilio ni paquetería: trabajamos por encargo y la entrega personal permite asesoría final y empaque de regalo preparado al momento. Esta es una decisión de la casa para garantizar que cada fragancia original llega en perfectas condiciones y sellada.",
        ],
      },
      {
        heading: "4. Empaque de regalo",
        bullets: [
          "Toda pieza sale en estuche de archivo con certificado de edición.",
          "Si es un regalo, podemos incluir nota manuscrita sin costo — pídela al confirmar tu reserva.",
        ],
      },
      {
        heading: "5. Imposibilidad de recoger",
        paragraphs: [
          "Si no puedes recoger en 60 días naturales tras el aviso de pieza lista, tu reserva queda en custodia de F&U sin costo adicional por 6 meses; después se aplicará la política de conservación acordada por escrito. Puedes reprogramar tu cita cuantas veces necesites dentro de ese periodo.",
        ],
      },
    ],
  },
  {
    slug: "devoluciones",
    title: "Política de Devoluciones",
    kicker: "Justas y claras",
    intro:
      "Cada fragancia F&U se reserva por encargo tras tu solicitud. Esta política explica qué se puede devolver, cuándo y cómo — con equilibrio entre tus derechos como consumidor (LFPC/PROFECO) y la naturaleza por encargo de cada reserva.",
    updated: "MMXXVI · última actualización",
    sections: [
      {
        heading: "1. ¿Aplica la devolución a productos por encargo?",
        paragraphs: [
          "Por tratarse de un pedido reservado por encargo conforme a especificaciones, NO procede la devolución por cambio de opinión, decisión unilateral o preferencia olfativa una vez confirmada tu reserva (LFPC Art. 56, servicios y bienes a medida). Te invitamos a probar las muestras o asesorarte con nuestro equipo antes de reservar — es parte del ritual F&U.",
        ],
      },
      {
        heading: "2. Devolución SÍ procede: defectos de fabricación",
        bullets: [
          "Defecto de sellado o empaque, fuga, error de etiqueta o daño comprobable en la pieza entregada.",
          "Ventana: 30 días naturales desde la entrega, presentando la referencia FU-XXXXXX y la pieza en su estuche.",
          "Solución a elegir: reposición sin costo de una pieza equivalente o reembolso íntegro del importe pagado.",
        ],
      },
      {
        heading: "3. Cancelación antes de la confirmación",
        bullets: [
          "Mientras tu reserva no haya sido confirmada con nuestro proveedor, puedes cancelar sin costo y con reembolso íntegro — escríbenos con tu referencia.",
          "Reembolsos: vía transferencia al mismo medio de pago, en un máximo de 10 días hábiles.",
        ],
      },
      {
        heading: "4. Procedimiento",
        bullets: [
          "Escribe a atencion@fuperfumes.com con el asunto «Devolución + referencia» y describe el motivo con fotografías si aplica.",
          "Nuestro equipo responde en máximo 72 horas con la evaluación y la solución propuesta.",
          "Si procede el reembolso, se ejecuta en 10 días hábiles; la pieza defectuosa se recoge o se cancela tu cita de entrega, según el caso.",
        ],
      },
      {
        heading: "5. Cuentas canceladas",
        paragraphs: [
          "Si cancelaste tu cuenta (derecho ARCO de cancelación), los encargos en proceso se atienden hasta su entrega; las devoluciones vigentes al momento de la baja siguen el procedimiento normal.",
        ],
      },
    ],
  },
  {
    slug: "cookies",
    title: "Política de Cookies",
    kicker: "Transparencia total",
    intro:
      "Usamos la mínima tecnología posible para que la tienda funcione. Aquí te decimos exactamente qué se guarda en tu navegador, para qué y por cuánto tiempo — cookie por cookie — y cómo tu consentimiento granular se registra con fecha, IP y versión del aviso.",
    updated: "MMXXVI · última actualización",
    sections: [
      {
        heading: "1. Inventario completo de cookies y almacenamiento",
        table: {
          headers: ["Nombre", "Tipo", "Duración", "Categoría", "Propósito"],
          rows: [
            ["fu_session", "Cookie httpOnly", "7 días (renovación deslizante)", "Esencial (siempre activa)", "Mantener tu sesión iniciada. Firma HMAC — no contiene datos personales legibles."],
            ["fu_csrf", "Cookie legible", "Sesión", "Esencial (siempre activa)", "Protección CSRF: doble envío de token en cada petición mutante."],
            ["fu_preauth", "Cookie httpOnly", "5 minutos", "Esencial (siempre activa)", "Paso intermedio del 2FA: nunca concede sesión."],
            ["fu-cookies-consent-v2", "localStorage", "Hasta que la borres", "Esencial (guarda tu elección)", "Recuerda tus preferencias granulares de cookies (esenciales/analíticas/marketing)."],
            ["fu-perfumes-v1", "localStorage", "Hasta que la borres", "Esencial (guarda tu selección)", "Carrito y wishlist: conserva tu selección entre visitas."],
            ["_turnstile-*", "Cookie temporal de Cloudflare", "Minutos", "Opcional (solo con claves activadas)", "Anti-bot en formularios de autenticación. No se usa rastreo publicitario."],
          ],
        },
        paragraphs: [
          "No usamos cookies publicitarias de terceros ni píxeles de rastreo. Si rechazas analíticas y marketing, la tienda funciona exactamente igual — solo perdemos métricas agregadas.",
        ],
      },
      {
        heading: "2. Consentimiento granular y registro inmutable",
        bullets: [
          "El banner te permite: aceptar todas, rechazar las no esenciales, o configurar cookie por cookie.",
          "Cada decisión se registra en nuestra bitácora de consentimientos con propósito, decisión, fecha-hora, IP y versión del aviso — registro inmutable (append-only), exigible como prueba de consentimiento (LFPDPPP Art. 24 / RGPD Art. 7).",
          "Las esenciales no se pueden desactivar porque la tienda deja de funcionar sin ellas; su base legal es la estricta necesidad técnica.",
        ],
      },
      {
        heading: "3. Cómo cambiar tu decisión",
        bullets: [
          "Borra «fu-cookies-consent-v2» desde tu navegador: el banner reaparecerá al recargar.",
          "O escríbenos a atencion@fuperfumes.com y ajustamos tus preferencias registradas.",
        ],
      },
    ],
  },
  {
    slug: "facturacion",
    title: "Facturación",
    kicker: "CFDI 4.0 · tus comprobantes",
    intro:
      "Generamos factura fiscal (CFDI 4.0) por cada encargo pagado. Así la solicitas, en qué tiempos y cómo corregir tus datos fiscales.",
    updated: "MMXXVI · última actualización",
    sections: [
      {
        heading: "1. Datos fiscales del emisor",
        bullets: [
          "Emisor: F&U Perfumes (razón social completa y RFC vigentes, inscritos ante el SAT).",
          "El RFC y la razón social exactos del emisor constan en cada comprobante y se confirman por correo al solicitar tu factura.",
          "Régimen fiscal: actividades empresariales; IVA aplicable según el artículo de la venta.",
        ],
      },
      {
        heading: "2. Método de emisión",
        bullets: [
          "Comprobante: CFDI 4.0 (ingresos), emitido vía proveedor autorizado de certificación del SAT.",
          "Entrega: PDF + XML por correo electrónico, en un máximo de 3 días hábiles tras confirmar el pago de tu reserva.",
          "Relación: la factura referencia tu pedido FU-XXXXXX para trazabilidad.",
        ],
      },
      {
        heading: "3. Datos que necesitamos de ti",
        bullets: [
          "RFC del receptor (persona física o moral) a 13 caracteres.",
          "Razón social o nombre completo tal como están registrados en el SAT.",
          "Código postal fiscal y régimen fiscal del receptor (obligatorios en CFDI 4.0).",
          "Uso del CFDI (G01 gastos en general, G03 otros, etc.).",
        ],
      },
      {
        heading: "4. Solicita tu factura",
        bullets: [
          "Ten a mano tu referencia FU-XXXXXX y tus datos fiscales.",
          "Escríbenos a atencion@fuperfumes.com con el asunto «Factura + referencia».",
          "La emitimos en un máximo de 3 días hábiles tras confirmar el pago.",
        ],
      },
      {
        heading: "5. Correcciones y sustituciones",
        bullets: [
          "Si detectas un error en tus datos fiscales, escríbenos dentro de los 5 días posteriores a la emisión para generar la sustitución (CFDI de sustitución o de egreso según el caso).",
          "Pasado ese plazo, la corrección queda sujeta a la normativa vigente del SAT y puede implicar emitir comprobante de egreso.",
        ],
      },
      {
        heading: "6. Conservación fiscal",
        paragraphs: [
          "Por obligación fiscal mexicana, los comprobantes y sus datos de pedido se conservan 7 años (CFF, Art. 30). El resto de tus datos personales sigue la política del Aviso de Privacidad.",
        ],
      },
    ],
  },
  {
    slug: "preguntas-frecuentes",
    title: "Preguntas frecuentes",
    kicker: "Respuestas rápidas",
    intro:
      "Las dudas más comunes sobre nuestros encargos, formatos, entregas y privacidad.",
    sections: [
      {
        heading: "¿Por qué debo esperar 2 semanas?",
        paragraphs: [
          "Cada fragancia original se reserva al recibir tu pedido y la confirmamos con nuestro proveedor. No manejamos inventario inmediato: eso garantiza exclusividad, pero requiere un tiempo de preparación de ~2 semanas.",
        ],
      },
      {
        heading: "¿Cuál es la diferencia entre Perfume, Elixir y Mist?",
        bullets: [
          "Eau de Parfum: concentración clásica, 8–10 horas de duración.",
          "Elixir: alta concentración, trazado íntimo y duración superior — la versión más intensa.",
          "Body Mist: ligera, para reaplicar durante el día y vestir la piel.",
        ],
      },
      {
        heading: "¿Puedo devolver mi fragancia?",
        paragraphs: [
          "Las piezas se reservan por encargo, así que no hay devolución por cambio de opinión. Sí hay reposición o reembolso ante defectos de fabricación dentro de 30 días — consulta la Política de Devoluciones.",
        ],
      },
      {
        heading: "¿Hacen envíos?",
        paragraphs: [
          "No. La entrega es personal, mediante recogida con cita previa — consulta Política de Entrega para todos los detalles.",
        ],
      },
      {
        heading: "¿Cómo consulto el estado de mi pedido?",
        paragraphs: [
          "Con tu referencia y el teléfono de la reserva en la página Consulta tu pedido, o desde Mi cuenta si registraste el pedido con tu sesión iniciada.",
        ],
      },
      {
        heading: "¿Cómo descargo o elimino mis datos?",
        paragraphs: [
          "Desde tu cuenta → sección Privacidad: puedes descargar todos tus datos en JSON, rectificarlos, oponerte al marketing o cancelar tu cuenta. Todo queda atendido en menos de 72 horas (ver Aviso de Privacidad).",
        ],
      },
      {
        heading: "¿Cómo reservo mi fragancia paso a paso?",
        paragraphs: [
          "Elige tu universo (Mujer, Hombre, Unisex o Kits), selecciona la fragancia y el tamaño (30, 50 o 100 ml), añádela a tu selección y confirma tu reserva. Recibirás un correo con la referencia FU-XXXXXX y las instrucciones para transferir el anticipo del 50%; al confirmarse el anticipo queda en preparación y el 50% restante se paga al entregar.",
        ],
      },
      {
        heading: "¿Qué métodos de pago aceptan?",
        paragraphs: [
          "Transferencia bancaria: al confirmar tu reserva te enviamos los datos para transferir el anticipo (mínimo 50% del total) y un concepto único con tu referencia. El 50% restante se paga al momento de la entrega personal. Tu reserva entra en preparación al validar el comprobante — normalmente el mismo día.",
        ],
      },
      {
        heading: "¿Puedo cancelar mi reserva?",
        paragraphs: [
          "Sí, mientras tu pedido siga pendiente de pago puedes cancelarlo escribiéndonos a atencion@fuperfumes.com con tu referencia. Una vez confirmado el pago, tu reserva queda en preparación y ya no admite cancelación (ver Términos y Condiciones).",
        ],
      },
      {
        heading: "¿Qué tamaño me conviene: 30, 50 o 100 ml?",
        bullets: [
          "30 ml: tamaño de prueba o de bolso — ideal para descubrir una nueva familia olfativa.",
          "50 ml: el clásico de tocador, equilibrio entre duración y precio.",
          "100 ml: para las fragancias de cabecera — mejor precio por mililitro.",
        ],
      },
      {
        heading: "¿Cuánto dura cada fragancia en la piel?",
        bullets: [
          "Eau de Parfum: 8–10 horas con proyección media-alta.",
          "Elixir: más de 10 horas, trazado íntimo y persistente.",
          "Body Mist: 3–4 horas, pensada para reaplicar.",
          "La duración exacta de cada pieza está indicada en su ficha.",
        ],
      },
      {
        heading: "¿Cómo conservo mi perfume para que dure más?",
        paragraphs: [
          "Guárdalo en su estuche, lejos de luz directa y fuentes de calor (baño no: humedad y cambios de temperatura). Bien conservado, un eau de parfum mantiene su perfil intacto de 12 a 24 meses tras abrirlo.",
        ],
      },
      {
        heading: "¿Las fragancias son veganas y libres de crueldad?",
        paragraphs: [
          "Sí. Las fragancias que distribuimos son originales y sus marcas no testan en animales; el catálogo no usa ingredientes de origen animal. Cada ficha publica su pirámide olfativa completa (salida, corazón y fondo) para que sepas exactamente qué llevas a la piel.",
        ],
      },
      {
        heading: "¿Puedo regalar una fragancia F&U?",
        paragraphs: [
          "Es nuestra reserva más pedida: los Kits de Descubrimiento y Signature vienen listos para regalar. En la nota de pedido (campo libre al confirmar) puedes indicarnos que es un regalo y prepararemos la entrega personal sin importes visibles.",
        ],
      },
      {
        heading: "¿Cómo cambio mi contraseña o mi correo?",
        paragraphs: [
          "Desde Mi cuenta → Seguridad puedes cambiar tu contraseña en cualquier momento. Para cambiar el correo de tu cuenta escríbenos desde el correo actual a atencion@fuperfumes.com — lo verificamos y lo actualizamos en menos de 72 horas.",
        ],
      },
      {
        heading: "¿Hacen fragancias personalizadas a medida?",
        paragraphs: [
          "De momento trabajamos el catálogo publicado: fragancias originales de perfumería selectiva. Si buscas algo fuera del catálogo (boda, aniversario, regalo corporativo), escríbenos a hola@fuperfumes.com — abrimos pocos encargos especiales al año.",
        ],
      },
    ],
  },
  {
    slug: "acerca-de-nosotros",
    title: "Acerca de F&U",
    kicker: "Proveedores y distribuidores",
    intro:
      "F&U Perfumes es proveedor y distribuidor de fragancias originales de perfumería selectiva en México. Aromas que enamoran, detalles que cuentan — cada pieza se encarga con su marca, llega sellada en su presentación original y se entrega personalmente.",
    sections: [
      {
        heading: "Nuestra filosofía",
        paragraphs: [
          "Creemos que una fragancia original no se improvisa: se encarga. Por eso no manejamos inventario de estantería — confirmamos cada unidad con la marca o el proveedor y la entregamos personalmente. Cada universo olfativo tiene su propio lenguaje, su propio ritual y su propia firma.",
        ],
      },
      {
        heading: "Qué hacemos como distribuidores",
        bullets: [
          "Seleccionamos y distribuimos fragancias originales, selladas, de marcas de perfumería selectiva — jamás imitaciones ni reenvasados.",
          "Trabajamos por encargo: tu reserva se confirma con nuestro proveedor en aproximadamente 2 semanas (ver Política de Entrega).",
          "Selección limitada MMXXVI: 17 fragancias exclusivas y 3 universos, con asesoría personalizada con cita previa para encontrar tu firma.",
        ],
      },
      {
        heading: "Qué no somos",
        paragraphs: [
          "No somos fabricantes ni perfumistas: no formulamos, reenvasamos ni modificamos ninguna fragancia. Cada unidad llega en su estuche original de la marca, con su sellado intacto. Y no procesamos cargos en línea: el pago se coordina al confirmar tu reserva — 50% de anticipo y 50% contra entrega personal (ver Términos & Condiciones).",
        ],
      },
      {
        heading: "Experiencias F&U",
        paragraphs: [
          "Sesiones privadas de cata olfativa, construcción de kit a medida y grabado de estuches, siempre sobre fragancias originales de nuestro catálogo. Pregunta por las experiencias al agendar tu cita.",
        ],
      },
    ],
  },
  {
    slug: "oportunidades-laborales",
    title: "Oportunidades Laborales",
    kicker: "Únete a F&U",
    intro:
      "Si la perfumería fina te mueve tanto como a nosotros, nos encantaría conocerte.",
    sections: [
      {
        heading: "Perfiles que buscamos",
        bullets: [
          "Perfumería: asesoría de ventas y curaduría de la selección de fragancias.",
          "Atención al cliente: asesoría personalizada y gestión de encargos.",
          "Contenido: fotografía de producto y dirección de arte.",
        ],
      },
      {
        heading: "Cómo postular y tratamiento de tus datos",
        bullets: [
          "Envía tu portafolio o CV a atencion@fuperfumes.com con el asunto «F&U + el puesto que te interesa».",
          "Tus datos de postulación se usan ÚNICAMENTE para evaluar tu candidatura y se eliminan a los 6 meses si no resultas seleccionada/o (Aviso de Privacidad §Conservación).",
          "Revisamos cada postulación personalmente y respondemos en un máximo de 3 semanas.",
        ],
      },
    ],
  },
  {
    slug: "mapa-del-sitio",
    title: "Mapa del sitio",
    kicker: "Todo a la vista",
    intro: "Todas las páginas de F&U Perfumes en un solo lugar.",
    sections: [
      {
        heading: "Tienda",
        bullets: [
          "Inicio — /",
          "Mujer · universo que enamora — /mujer",
          "Hombre · universo de carácter — /hombre",
          "Unisex · universo sin etiquetas — /unisex",
          "Kits & descuentos — /kits",
          "Novedades — /novedades",
        ],
      },
      {
        heading: "Tu cuenta",
        bullets: [
          "Iniciar sesión / crear cuenta — /cuenta",
          "Consulta tu pedido — /pedidos",
          "Descargar tus datos y derechos ARCO — /cuenta → Privacidad",
          "Gestión de roles del equipo (superadmin) — /admin/usuarios",
        ],
      },
      {
        heading: "Legal & ayuda",
        bullets: [
          "Aviso de Privacidad (LFPDPPP) — /legal/privacidad",
          "Términos & Condiciones — /legal/terminos",
          "Política de Entrega (por encargo, sin envíos) — /legal/envios",
          "Política de Devoluciones — /legal/devoluciones",
          "Política de Cookies — /legal/cookies",
          "Facturación — /legal/facturacion",
          "Preguntas frecuentes — /legal/preguntas-frecuentes",
          "Acerca de F&U — /legal/acerca-de-nosotros",
          "Oportunidades laborales — /legal/oportunidades-laborales",
        ],
      },
    ],
  },
];

export const legalBySlug = (slug: string): LegalDoc | undefined => {
  const canonical = LEGAL_SLUG_ALIASES[slug] ?? slug;
  return LEGAL_DOCS.find((d) => d.slug === canonical);
};
