import Link from "next/link";

// Texto de la política de privacidad de MENIUS. Lo usan /privacy (sitio de
// MENIUS, oscuro) y /[slug]/legal/privacy (dentro de la tienda, claro).

const DARK =
  "prose prose-invert prose-lg max-w-none prose-headings:font-semibold prose-headings:text-white prose-headings:tracking-tight prose-h2:text-xl prose-h2:mt-10 prose-h2:mb-4 prose-h3:text-base prose-h3:mt-6 prose-h3:mb-3 prose-p:text-gray-400 prose-p:leading-relaxed prose-p:text-[15px] prose-li:text-gray-400 prose-li:text-[15px] prose-strong:text-white prose-a:text-emerald-400 prose-a:no-underline hover:prose-a:text-emerald-300 prose-code:text-emerald-300 prose-code:bg-emerald-500/[0.08] prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded prose-code:text-sm prose-code:before:content-none prose-code:after:content-none";

export const LEGAL_PROSE_LIGHT =
  "prose max-w-none prose-headings:font-semibold prose-headings:text-[#111114] prose-headings:tracking-tight prose-h2:text-[19px] prose-h2:mt-9 prose-h2:mb-3 prose-h3:text-base prose-h3:mt-6 prose-h3:mb-2 prose-p:text-[#4f4f57] prose-p:leading-relaxed prose-p:text-[15px] prose-li:text-[#4f4f57] prose-li:text-[15px] prose-strong:text-[#111114] prose-a:text-[#047a65] prose-a:underline-offset-2";

function ContentEs({ className }: { className: string }) {
  return (
    <div className={className}>
      <h2>1. Introducción</h2>
      <p>
        MENIUS (&ldquo;nosotros&rdquo;, &ldquo;nuestro&rdquo; o &ldquo;la
        Plataforma&rdquo;) es una plataforma de software como servicio (SaaS)
        que permite a restaurantes crear menús digitales, recibir pedidos en
        línea y gestionar su negocio. Esta Política de Privacidad describe cómo
        recopilamos, usamos, almacenamos y protegemos la información personal de
        nuestros usuarios.
      </p>
      <p>
        Al utilizar MENIUS, aceptas las prácticas descritas en esta política. Si
        no estás de acuerdo, por favor no utilices nuestros servicios.
      </p>

      <h2>2. Información que Recopilamos</h2>
      <h3>2.1 Datos de Restaurantes (Clientes Comerciales)</h3>
      <ul>
        <li>
          <strong>Datos de cuenta:</strong> nombre, correo electrónico,
          contraseña (encriptada), nombre del restaurante.
        </li>
        <li>
          <strong>Datos del negocio:</strong> nombre del restaurante, dirección,
          URL del menú (slug), logo, categorías, productos, precios, imágenes de
          productos.
        </li>
        <li>
          <strong>Datos de facturación:</strong> procesados directamente por
          Stripe. MENIUS no almacena números de tarjetas de crédito ni datos
          financieros sensibles.
        </li>
        <li>
          <strong>Constancia de aceptación:</strong> qué versión de los términos y de esta
          política aceptaste, el permiso para llamarte (con el teléfono), la
          fecha y la dirección IP.
        </li>
        <li>
          <strong>Datos de uso:</strong> acceso al dashboard, frecuencia de uso,
          acciones realizadas.
        </li>
      </ul>
      <h3>2.2 Datos de Consumidores Finales (Clientes del Restaurante)</h3>
      <ul>
        <li>
          <strong>Datos de pedido:</strong> nombre del cliente, teléfono,
          correo electrónico (opcional), dirección de entrega y su ubicación
          en el mapa (si aplica), contenido del pedido, notas especiales.
        </li>
        <li>
          <strong>Alergias:</strong> si las indicas al pedir, se guardan en las notas del
          pedido para que el restaurante las vea al prepararlo.
        </li>
        <li>
          <strong>Historial con el restaurante:</strong> si un pedido no se
          recoge, no se recibe o no se paga, el restaurante puede dejarlo
          registrado. Ese registro solo lo ve ese restaurante y puede hacer que
          te pida pagar por adelantado en tus próximos pedidos.
        </li>
        <li>
          <strong>Fotos de comprobante de entrega:</strong> cuando un
          restaurante utiliza la función de delivery con repartidores propios,
          el repartidor puede subir una fotografía como comprobante de entrega.
          Esta foto puede incluir el exterior del domicilio de entrega. Se
          almacena de forma segura en Supabase Storage y solo la ven el
          restaurante y la persona que hizo el pedido. La foto se conserva
          junto con el historial del pedido.
        </li>
        <li>
          <strong>Datos técnicos:</strong> dirección IP (para seguridad y rate
          limiting), tipo de navegador, dispositivo.
        </li>
      </ul>
      <h3>App MENIUS para clientes (iOS y Android)</h3>
      <p>
        Puedes pedir desde la app MENIUS sin crear una cuenta. Además de los
        datos del pedido:
      </p>
      <ul>
        <li>
          <strong>Avisos:</strong> si los aceptas, guardamos el identificador de
          notificaciones de tu teléfono junto a tu pedido para avisarte de su
          estado. Lo borramos cuando el pedido termina.
        </li>
        <li>
          <strong>Cámara:</strong> solo para leer el código QR del restaurante.
          No guardamos ni enviamos imágenes.
        </li>
        <li>
          <strong>En tu teléfono:</strong> tus restaurantes, tu carrito y tus
          pedidos recientes se guardan en el teléfono.
        </li>
        <li>
          <strong>Ubicación:</strong> la app no pide la ubicación GPS de tu
          teléfono.
        </li>
      </ul>
      <h3>2.4 Datos de Repartidores</h3>
      <p>
        Los repartidores de un restaurante usan la página web del repartidor
        o, cuando esté disponible, la app MENIUS Driver (iOS y Android). El restaurante da de alta al
        repartidor y vincula su teléfono con un código de un solo uso: el
        repartidor no crea una cuenta ni una contraseña.
      </p>
      <ul>
        <li>
          <strong>Nombre y teléfono:</strong> los carga el restaurante. La
          persona que hizo el pedido ve el nombre del repartidor, no su
          teléfono.
        </li>
        <li>
          <strong>Ubicación precisa:</strong> solo mientras el repartidor tiene
          un reparto en curso, desde que recoge el pedido hasta que termina la
          última entrega del viaje. En ese tiempo la app la sigue enviando
          aunque el teléfono esté bloqueado, y el teléfono lo indica (en
          Android, con una notificación fija). Sin un reparto en curso, la app
          no envía la ubicación. La posición en vivo la ven el restaurante y la
          persona que hizo el pedido. Además guardamos el recorrido de cada
          reparto (los puntos GPS) junto con el pedido, para resolver reclamos
          y detectar cortes de señal.
        </li>
        <li>
          <strong>Botón de emergencia:</strong> si el repartidor lo usa, se
          guarda su ubicación en ese momento y se avisa al restaurante.
        </li>
        <li>
          <strong>Cámara:</strong> para la foto de entrega (ver 2.2) y para
          escanear el código QR del ticket del pedido. La imagen del código QR
          no se guarda.
        </li>
        <li>
          <strong>Efectivo y propinas:</strong> lo que el repartidor cobró en
          efectivo y entregó al restaurante, para que el restaurante lo
          confirme.
        </li>
        <li>
          <strong>Notas de acceso:</strong> indicaciones que el repartidor deja
          sobre cómo entrar a una dirección (timbre, portería). Las ven los
          demás repartidores del mismo restaurante.
        </li>
        <li>
          <strong>Identificador de avisos del teléfono:</strong> el token de
          notificaciones y el idioma de la app, para avisar al repartidor
          cuando le asignan un pedido.
        </li>
      </ul>
      <p>
        No vendemos estos datos ni los usamos para publicidad, y la app no
        incluye herramientas de publicidad ni rastrea al repartidor entre apps.
      </p>
      <h3>2.3 Datos Recopilados Automáticamente</h3>
      <ul>
        <li>
          Cookies de sesión necesarias para autenticación (ver nuestra{" "}
          <Link href="/cookies">Política de Cookies</Link>).
        </li>
        <li>
          Registros de servidor (logs) con fines de seguridad y diagnóstico.
        </li>
        <li>
          Grabaciones de algunas sesiones para detectar errores (ver Sentry en
          la sección 4).
        </li>
        <li>
          Datos de uso: páginas visitadas y pasos completados (ver PostHog en
          la sección 4).
        </li>
      </ul>

      <h2>3. Cómo Usamos la Información</h2>
      <ul>
        <li>
          <strong>Proveer el servicio:</strong> crear y mostrar menús digitales,
          procesar pedidos, gestionar suscripciones.
        </li>
        <li>
          <strong>Comunicaciones:</strong> enviar confirmaciones de pedidos,
          notificaciones de estado, alertas de facturación y actualizaciones del
          servicio.
        </li>
        <li>
          <strong>Mejora del producto:</strong> analizar el uso agregado y
          anónimo para mejorar la plataforma.
        </li>
        <li>
          <strong>Seguridad:</strong> detectar y prevenir fraudes, abusos o
          accesos no autorizados.
        </li>
        <li>
          <strong>Cumplimiento legal:</strong> cumplir con obligaciones legales,
          regulatorias o judiciales.
        </li>
      </ul>

      <h2>4. Con Quién Compartimos la Información</h2>
      <p>
        No vendemos ni alquilamos datos personales. Compartimos información
        únicamente con:
      </p>
      <ul>
        <li>
          <strong>Stripe:</strong> para procesar pagos y suscripciones de forma
          segura.{" "}
          <a
            href="https://stripe.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
          >
            Política de Stripe
          </a>
          .
        </li>
        <li>
          <strong>Supabase:</strong> nuestra infraestructura de base de datos y
          autenticación, alojada en servidores seguros.{" "}
          <a
            href="https://supabase.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
          >
            Política de Supabase
          </a>
          .
        </li>
        <li>
          <strong>Resend:</strong> para enviar correos: los del pedido y la
          cuenta y, solo a quien lo aceptó, promociones del restaurante, con
          enlace para darse de baja.{" "}
          <a
            href="https://resend.com/legal/privacy-policy"
            target="_blank"
            rel="noopener noreferrer"
          >
            Política de Resend
          </a>
          .
        </li>
        <li>
          <strong>Vercel:</strong> aloja nuestro sitio y las tiendas de los
          restaurantes, y procesa cada visita. Sus registros técnicos incluyen
          la dirección IP, el navegador y la página solicitada.
        </li>
        <li>
          <strong>Sentry:</strong> para detectar y diagnosticar errores. Recibe
          datos técnicos del error (página, navegador, dispositivo y dirección
          IP). Además, en alrededor del 5% de las visitas, y en las sesiones del
          panel, el Counter, la cocina y las páginas de acceso en las que ocurre
          un error, graba cómo se ve y se usa la página. En los menús, el pago y
          el seguimiento de pedidos todo el texto queda enmascarado y no se
          guarda el contenido de las solicitudes a nuestros servidores. En el
          panel, el Counter y la cocina se enmascara lo que se escribe en los
          campos de formulario, pero puede verse el resto del texto en pantalla
          y el contenido de las solicitudes a nuestros servidores.
        </li>
        <li>
          <strong>PostHog:</strong> para medir cómo se usa MENIUS (qué páginas
          se visitan y qué pasos se completan al pedir o al configurar la
          tienda). En las tiendas las visitas son anónimas. En el panel recibe
          tu nombre, tu email y el restaurante. No usa cookies: guarda un
          identificador en el almacenamiento de sesión del navegador, que se
          borra al cerrar la pestaña. No graba sesiones.
        </li>
        <li>
          <strong>Crisp:</strong> para el chat de soporte de nuestro sitio y del
          panel. Recibe los mensajes que nos escribes y, si tienes sesión
          iniciada en el panel, tu nombre y tu email.
        </li>
        <li>
          <strong>Mapbox:</strong> para autocompletar la dirección al hacer un
          pedido con entrega (y en la configuración del restaurante), para
          mostrar el mapa de la entrega y para el mapa del viaje en la app del
          repartidor. Recibe lo que escribes en el campo de dirección, la
          dirección elegida, la zona del mapa que se muestra y datos técnicos
          del navegador o del teléfono, y puede recibir datos de ubicación
          anonimizados para mejorar sus mapas.
        </li>
        <li>
          <strong>Google Maps:</strong> para mostrar el mapa de la entrega
          cuando el de Mapbox no está disponible y cuando tocas &quot;Abrir en
          Google Maps&quot;. Recibe la dirección de entrega. En la app del
          repartidor, también para la navegación paso a paso: recibe la
          ubicación del repartidor y el destino mientras navega.
        </li>
        <li>
          <strong>Expo, Apple y Google (Firebase):</strong> para enviar los
          avisos de la app de clientes y de la app del repartidor. Reciben el identificador de avisos
          del teléfono y el texto del aviso.
        </li>
        <li>
          <strong>Twilio:</strong> para la llamada automática que avisa al restaurante de un
          pedido sin aceptar o de una tablet desconectada, si la activa. Recibe
          el teléfono que puso el restaurante y el mensaje; no recibe datos de
          los clientes.
        </li>
        <li>
          <strong>Wompi y Mercado Pago:</strong> solo en los restaurantes que los usan para
          cobrar. Reciben el nombre, el teléfono y el email de quien paga, y el
          total del pedido.
        </li>
        <li>
          <strong>Cloudflare (Turnstile):</strong> para comprobar que quien crea una cuenta o
          inicia sesión es una persona. Recibe la dirección IP y datos técnicos
          del navegador.
        </li>
        <li>
          <strong>Upstash:</strong> para limitar abusos. Guarda por poco tiempo la dirección
          IP y cuántas solicitudes hizo.
        </li>
        <li>
          <strong>Google (Gemini):</strong> para las funciones de IA del panel:
          generar y mejorar fotos de productos, escribir descripciones, importar
          el menú desde una foto y sugerir textos de campañas y publicaciones
          para redes. Recibe descripciones y fotos de productos, fotos del menú
          y textos del restaurante. Para sugerir campañas y publicaciones
          también puede recibir el texto de reseñas de clientes (en las
          publicaciones, con el nombre que puso quien la escribió). Si Gemini no
          responde, esos textos se piden a <strong>OpenRouter</strong> como
          respaldo, con los mismos datos.
        </li>
        <li>
          <strong>fal.ai:</strong> para generar y mejorar fotos de productos con
          IA. Recibe descripciones y fotos de productos; no recibe datos de los
          clientes del restaurante.
        </li>
        <li>
          <strong>Anthropic (Claude):</strong> para el asistente de IA del panel
          (MENIUS AI) y para sugerir respuestas a reseñas. Cuando el restaurante
          usa el asistente, enviamos a la API de Anthropic lo que escribe en el
          chat y los datos del negocio necesarios para responder: menú, ventas,
          pedidos, promociones, mesas, equipo y las reseñas recientes (texto,
          calificación y el nombre que puso quien la escribió). Si pregunta por
          sus clientes o por los pedidos del día, también se envían el nombre
          del cliente, su historial de pedidos (cantidad, total gastado y
          fechas) y las etiquetas y notas que el restaurante le haya puesto.{" "}
          <strong>No se envían el teléfono ni el email de los clientes.</strong>{" "}
          Para sugerir la respuesta a una reseña se envían su texto, su
          calificación y el nombre de quien la escribió. Anthropic procesa estos
          datos como proveedor nuestro, conforme a su{" "}
          <a
            href="https://www.anthropic.com/legal/privacy"
            target="_blank"
            rel="noopener noreferrer"
          >
            Política de Privacidad
          </a>
          .
        </li>
        <li>
          <strong>Autoridades legales:</strong> cuando sea requerido por ley,
          orden judicial o proceso legal.
        </li>
      </ul>

      <h2>5. Retención de Datos</h2>
      <ul>
        <li>
          <strong>Cuentas activas:</strong> mantenemos los datos mientras la
          cuenta esté activa.
        </li>
        <li>
          <strong>Cuentas sin uso:</strong> si un restaurante deja de usar
          MENIUS, conservamos sus datos para que pueda volver.
        </li>
        <li>
          <strong>Cuentas eliminadas:</strong> el dueño puede eliminar la cuenta
          desde el panel. Todos sus restaurantes, menús, fotos, pedidos y clientes
          se borran en ese momento y no se pueden recuperar. Las copias de
          seguridad y la constancia de que aceptaste nuestros términos no se
          borran solas: para eso, o si prefieres que lo hagamos nosotros,
          escríbenos a{" "}
          <a href="mailto:hola@menius.app">hola@menius.app</a>. Borraremos todo, salvo lo que debamos conservar por obligación legal (por
          ejemplo, registros fiscales).
        </li>
        <li>
          <strong>Pedidos de consumidores:</strong> se conservan como parte del
          historial del restaurante mientras su cuenta exista. Si hiciste un
          pedido y quieres que borremos tus datos, escríbenos a{" "}
          <a href="mailto:hola@menius.app">hola@menius.app</a>.
        </li>
        <li>
          <strong>Repartidores:</strong> el perfil se conserva mientras el
          restaurante tenga al repartidor en su equipo. Cuando lo quita,
          borramos su perfil, el vínculo con su teléfono, sus avisos, sus
          entregas de efectivo y sus alertas, y la app deja de tener acceso.
          Los pedidos que entregó (con su nombre, la foto y el recorrido)
          siguen en el historial del restaurante. Si eres repartidor y quieres
          que borremos también esos datos, escríbenos a{" "}
          <a href="mailto:hola@menius.app">hola@menius.app</a>.
        </li>
        <li>
          <strong>Logs de seguridad:</strong> se retienen por 30 días.
        </li>
      </ul>

      <h2>6. Seguridad</h2>
      <p>
        Implementamos medidas de seguridad estándar de la industria, incluyendo:
      </p>
      <ul>
        <li>Cifrado en tránsito (HTTPS/TLS) y en reposo.</li>
        <li>Autenticación segura con tokens JWT.</li>
        <li>
          Row Level Security (RLS) en la base de datos para aislamiento de datos
          entre restaurantes.
        </li>
        <li>Rate limiting en endpoints públicos.</li>
        <li>
          Contraseñas encriptadas con bcrypt (gestionado por Supabase Auth).
        </li>
        <li>Headers de seguridad (CSP, X-Frame-Options, etc.).</li>
      </ul>

      <h2>7. Tus Derechos</h2>
      <p>Dependiendo de tu ubicación, puedes tener los siguientes derechos:</p>
      <ul>
        <li>
          <strong>Acceso:</strong> solicitar una copia de tus datos personales.
        </li>
        <li>
          <strong>Rectificación:</strong> corregir datos inexactos o
          incompletos.
        </li>
        <li>
          <strong>Eliminación:</strong> solicitar la eliminación de tus datos
          (&ldquo;derecho al olvido&rdquo;).
        </li>
        <li>
          <strong>Portabilidad:</strong> recibir tus datos en un formato
          estructurado y legible.
        </li>
        <li>
          <strong>Oposición:</strong> oponerte al procesamiento de tus datos
          para ciertos fines.
        </li>
        <li>
          <strong>Retirar consentimiento:</strong> cuando el procesamiento se
          base en tu consentimiento.
        </li>
      </ul>
      <p>
        Para ejercer cualquiera de estos derechos, contáctanos en{" "}
        <a href="mailto:hola@menius.app">hola@menius.app</a>.
      </p>

      <h2>8. Residentes de California (CCPA)</h2>
      <p>
        Si eres residente de California, tienes derechos adicionales bajo la Ley
        de Privacidad del Consumidor de California (CCPA), incluyendo el derecho
        a saber qué datos recopilamos, el derecho a la eliminación, y el derecho
        a no ser discriminado por ejercer tus derechos. No vendemos información
        personal.
      </p>

      <h2>9. Residentes de Virginia</h2>
      <p>
        Cumplimos con la Ley de Protección de Datos del Consumidor de Virginia
        (VCDPA), incluyendo el derecho de acceso, corrección, eliminación y
        portabilidad de datos, así como el derecho a optar por no recibir
        publicidad dirigida o la venta de datos personales. Para ejercer estos
        derechos, contáctanos en{" "}
        <a href="mailto:hola@menius.app">hola@menius.app</a>.
      </p>

      <h2>10. Menores de Edad</h2>
      <p>
        MENIUS no está dirigido a menores de 13 años. No recopilamos
        deliberadamente información de menores. Si descubrimos que hemos
        recopilado datos de un menor, los eliminaremos de inmediato.
      </p>

      <h2>11. Cambios a esta Política</h2>
      <p>
        Podemos actualizar esta política periódicamente. Notificaremos cambios
        significativos por correo electrónico o mediante un aviso en la
        plataforma. La fecha de &ldquo;última actualización&rdquo; al inicio de
        esta página indica cuándo se realizó la revisión más reciente.
      </p>

      <h2>12. Contacto</h2>
      <p>
        Si tienes preguntas sobre esta Política de Privacidad, puedes
        contactarnos en:
      </p>
      <ul>
        <li>
          <strong>Empresa:</strong> MENIUS LLC
        </li>
        <li>
          <strong>Dirección:</strong> 8401 Mayland Dr, Ste S, Henrico, VA 23294,
          EE.UU.
        </li>
        <li>
          <strong>Email:</strong>{" "}
          <a href="mailto:hola@menius.app">hola@menius.app</a>
        </li>
        <li>
          <strong>Sitio web:</strong>{" "}
          <a href="https://menius.app">menius.app</a>
        </li>
      </ul>
    </div>
  );
}

function ContentEn({ className }: { className: string }) {
  return (
    <div className={className}>
      <h2>1. Introduction</h2>
      <p>
        MENIUS (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;the
        Platform&rdquo;) is a software-as-a-service (SaaS) platform that enables
        restaurants to create digital menus, receive online orders, and manage
        their business. This Privacy Policy describes how we collect, use,
        store, and protect the personal information of our users.
      </p>
      <p>
        By using MENIUS, you accept the practices described in this policy. If
        you do not agree, please do not use our services.
      </p>

      <h2>2. Information We Collect</h2>
      <h3>2.1 Restaurant Data (Business Clients)</h3>
      <ul>
        <li>
          <strong>Account data:</strong> name, email address, password
          (encrypted), restaurant name.
        </li>
        <li>
          <strong>Business data:</strong> restaurant name, address, menu URL
          (slug), logo, categories, products, prices, product images.
        </li>
        <li>
          <strong>Billing data:</strong> processed directly by Stripe. MENIUS
          does not store credit card numbers or sensitive financial data.
        </li>
        <li>
          <strong>Acceptance record:</strong> which version of the terms and of
          this policy you accepted, your permission for us to call you (with the
          phone number), the date and the IP address.
        </li>
        <li>
          <strong>Usage data:</strong> dashboard access, usage frequency,
          actions performed.
        </li>
      </ul>
      <h3>2.2 End Consumer Data (Restaurant Customers)</h3>
      <ul>
        <li>
          <strong>Order data:</strong> customer name, phone number, email
          (optional), delivery address and its map location (if applicable),
          order contents, special notes.
        </li>
        <li>
          <strong>Allergies:</strong> if you enter them when ordering, they are saved in the
          order notes so the restaurant sees them when preparing it.
        </li>
        <li>
          <strong>History with the restaurant:</strong> if an order is not
          picked up, not received or not paid for, the restaurant may record
          it. Only that restaurant sees this record, and it may lead the
          restaurant to ask you to pay in advance on future orders.
        </li>
        <li>
          <strong>Proof-of-delivery photos:</strong> when a restaurant uses the
          delivery feature with their own drivers, the driver may upload a
          photograph as proof of delivery. This photo may include an image of
          the delivery address exterior. It is stored securely in Supabase
          Storage, seen only by the restaurant and the person who placed the
          order, and retained alongside the order history.
        </li>
        <li>
          <strong>Technical data:</strong> IP address (for security and rate
          limiting), browser type, device.
        </li>
      </ul>
      <h3>MENIUS app for customers (iOS and Android)</h3>
      <p>
        You can order from the MENIUS app without creating an account. In
        addition to the order data:
      </p>
      <ul>
        <li>
          <strong>Notifications:</strong> if you allow them, we store your
          phone&apos;s notification identifier with your order to tell you its
          status. We delete it when the order is finished.
        </li>
        <li>
          <strong>Camera:</strong> only to read the restaurant&apos;s QR code.
          We do not store or send images.
        </li>
        <li>
          <strong>On your phone:</strong> your restaurants, your cart and your
          recent orders are saved on the phone.
        </li>
        <li>
          <strong>Location:</strong> the app does not ask for your phone&apos;s
          GPS location.
        </li>
      </ul>
      <h3>2.4 Driver Data</h3>
      <p>
        A restaurant&apos;s drivers use the driver web page or, once it is
        available, the MENIUS Driver app (iOS and Android). The restaurant adds the driver and
        links their phone with a one-time code: the driver does not create an
        account or a password.
      </p>
      <ul>
        <li>
          <strong>Name and phone number:</strong> entered by the restaurant.
          The person who placed the order sees the driver&apos;s name, not
          their phone number.
        </li>
        <li>
          <strong>Precise location:</strong> only while the driver has a
          delivery in progress, from picking up the order until the last
          delivery of the trip is completed. During that time the app keeps
          sending it even when the phone is locked, and the phone shows it (on
          Android, with an ongoing notification). Without a delivery in
          progress, the app does not send the location. The live position is
          seen by the restaurant and the person who placed the order. We also
          keep the route of each delivery (the GPS points) with the order, to
          resolve complaints and detect signal gaps.
        </li>
        <li>
          <strong>Emergency button:</strong> if the driver uses it, their
          location at that moment is saved and the restaurant is alerted.
        </li>
        <li>
          <strong>Camera:</strong> for the proof-of-delivery photo (see 2.2)
          and to scan the QR code on the order ticket. The QR code image is
          not stored.
        </li>
        <li>
          <strong>Cash and tips:</strong> what the driver collected in cash
          and handed in to the restaurant, so the restaurant can confirm it.
        </li>
        <li>
          <strong>Entry notes:</strong> directions the driver leaves on how to
          get into an address (buzzer, doorman). Other drivers of the same
          restaurant can see them.
        </li>
        <li>
          <strong>Phone notification identifier:</strong> the push token and
          the app language, to notify the driver when an order is assigned to
          them.
        </li>
      </ul>
      <p>
        We do not sell this data or use it for advertising, and the app does
        not include advertising tools or track the driver across apps.
      </p>
      <h3>2.3 Automatically Collected Data</h3>
      <ul>
        <li>
          Session cookies necessary for authentication (see our{" "}
          <Link href="/cookies">Cookie Policy</Link>).
        </li>
        <li>Server logs for security and diagnostic purposes.</li>
        <li>
          Recordings of some sessions to detect errors (see Sentry in section
          4).
        </li>
        <li>
          Usage data: pages visited and steps completed (see PostHog in
          section 4).
        </li>
      </ul>

      <h2>3. How We Use Information</h2>
      <ul>
        <li>
          <strong>Provide the service:</strong> create and display digital
          menus, process orders, manage subscriptions.
        </li>
        <li>
          <strong>Communications:</strong> send order confirmations, status
          notifications, billing alerts, and service updates.
        </li>
        <li>
          <strong>Product improvement:</strong> analyze aggregate and anonymous
          usage to improve the platform.
        </li>
        <li>
          <strong>Security:</strong> detect and prevent fraud, abuse, or
          unauthorized access.
        </li>
        <li>
          <strong>Legal compliance:</strong> fulfill legal, regulatory, or
          judicial obligations.
        </li>
      </ul>

      <h2>4. Who We Share Information With</h2>
      <p>
        We do not sell or rent personal data. We share information only with:
      </p>
      <ul>
        <li>
          <strong>Stripe:</strong> to process payments and subscriptions
          securely.{" "}
          <a
            href="https://stripe.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
          >
            Stripe Policy
          </a>
          .
        </li>
        <li>
          <strong>Supabase:</strong> our database and authentication
          infrastructure, hosted on secure servers.{" "}
          <a
            href="https://supabase.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
          >
            Supabase Policy
          </a>
          .
        </li>
        <li>
          <strong>Resend:</strong> to send emails: order and account messages and,
          only to people who opted in, the restaurant&apos;s promotions, with an
          unsubscribe link.{" "}
          <a
            href="https://resend.com/legal/privacy-policy"
            target="_blank"
            rel="noopener noreferrer"
          >
            Resend Policy
          </a>
          .
        </li>
        <li>
          <strong>Vercel:</strong> hosts our website and the restaurants&apos;
          stores, and processes every visit. Its technical logs include the IP
          address, the browser and the page requested.
        </li>
        <li>
          <strong>Sentry:</strong> to detect and diagnose errors. It receives
          technical data about the error (page, browser, device and IP
          address). In addition, on about 5% of visits, and on dashboard,
          Counter, kitchen and sign-in sessions where an error occurs, it
          records how the page looks and is used. On menus, checkout and order
          tracking, all text is masked and the content of requests to our
          servers is not stored. On the dashboard, Counter and kitchen, what you
          type into form fields is masked, but the rest of the on-screen text
          may be visible, as well as the content of requests to our servers.
        </li>
        <li>
          <strong>PostHog:</strong> to measure how MENIUS is used (which pages
          are visited and which steps are completed when ordering or setting
          up the store). Store visits are anonymous. In the dashboard it
          receives your name, your email and the restaurant. It does not use
          cookies: it keeps an identifier in the browser&apos;s session storage,
          which is deleted when the tab closes. It does not record sessions.
        </li>
        <li>
          <strong>Crisp:</strong> for the support chat on our website and in
          the dashboard. It receives the messages you send us and, if you are
          signed in to the dashboard, your name and email.
        </li>
        <li>
          <strong>Mapbox:</strong> to autocomplete the address when you place a
          delivery order (and in the restaurant&apos;s settings), to show the
          delivery map and for the trip map in the driver app. It receives what
          you type in the address field, the address you pick, the map area
          being shown and technical data about the browser or phone, and may
          receive anonymized location data to improve its maps.
        </li>
        <li>
          <strong>Google Maps:</strong> to show the delivery map when the
          Mapbox map is not available and when you tap &quot;Open in Google
          Maps&quot;. It receives the delivery address. In the driver app, also
          for turn-by-turn navigation: it receives the driver&apos;s location
          and destination while navigating.
        </li>
        <li>
          <strong>Expo, Apple and Google (Firebase):</strong> to send the
          notifications of the customer app and the driver app. They receive the phone&apos;s
          notification identifier and the text of the notification.
        </li>
        <li>
          <strong>Twilio:</strong> for the automated call that alerts the restaurant to an
          unaccepted order or a disconnected tablet, if it turns the call on. It
          receives the phone number the restaurant entered and the message; it
          does not receive customer data.
        </li>
        <li>
          <strong>Wompi and Mercado Pago:</strong> only at restaurants that use them to take
          payments. They receive the payer&apos;s name, phone number and email,
          and the order total.
        </li>
        <li>
          <strong>Cloudflare (Turnstile):</strong> to check that whoever creates an account or
          signs in is a person. It receives the IP address and technical browser
          data.
        </li>
        <li>
          <strong>Upstash:</strong> to limit abuse. It briefly stores the IP address and how
          many requests it made.
        </li>
        <li>
          <strong>Google (Gemini):</strong> for the AI features in the
          dashboard: generating and enhancing product photos, writing
          descriptions, importing the menu from a photo, and suggesting copy
          for campaigns and social media posts. It receives product
          descriptions and photos, menu photos and the restaurant&apos;s text.
          To suggest campaigns and posts it may also receive the text of
          customer reviews (for posts, with the name the reviewer entered). If
          Gemini does not respond, that copy is requested from{" "}
          <strong>OpenRouter</strong> as a backup, with the same data.
        </li>
        <li>
          <strong>fal.ai:</strong> to generate and enhance product photos with
          AI. It receives product descriptions and photos; it does not receive
          data about the restaurant&apos;s customers.
        </li>
        <li>
          <strong>Anthropic (Claude):</strong> for the dashboard AI assistant
          (MENIUS AI) and to suggest replies to reviews. When the restaurant
          uses the assistant, we send the Anthropic API what it types in the
          chat and the business data needed to answer: menu, sales, orders,
          promotions, tables, team, and recent reviews (text, rating and the
          name the reviewer entered). If it asks about its customers or
          today&apos;s orders, we also send the customer&apos;s name, their
          order history (number of orders, total spent and dates) and any tags
          and notes the restaurant added.{" "}
          <strong>Customers&apos; phone numbers and emails are not sent.</strong>{" "}
          To suggest a reply to a review, we send its text, its rating and the
          reviewer&apos;s name. Anthropic processes this data as our service
          provider, under its{" "}
          <a
            href="https://www.anthropic.com/legal/privacy"
            target="_blank"
            rel="noopener noreferrer"
          >
            Privacy Policy
          </a>
          .
        </li>
        <li>
          <strong>Legal authorities:</strong> when required by law, court order,
          or legal process.
        </li>
      </ul>

      <h2>5. Data Retention</h2>
      <ul>
        <li>
          <strong>Active accounts:</strong> we maintain data as long as the
          account is active.
        </li>
        <li>
          <strong>Unused accounts:</strong> if a restaurant stops using MENIUS,
          we keep its data so it can come back.
        </li>
        <li>
          <strong>Deleted accounts:</strong> the owner can delete the account
          from the dashboard. All of its restaurants, menus, photos, orders and
          customers are erased right away and cannot be recovered. Backup copies
          and the record that you accepted our terms are not erased
          automatically: for that, or if you would rather we do it, write to us
          at{" "}
          <a href="mailto:hello@menius.app">hello@menius.app</a>. We will delete
          everything, except for what we must keep to meet legal obligations
          (tax records, for example).
        </li>
        <li>
          <strong>Consumer orders:</strong> kept as part of the
          restaurant&apos;s order history for as long as its account exists. If
          you placed an order and want us to delete your data, write to us at{" "}
          <a href="mailto:hello@menius.app">hello@menius.app</a>.
        </li>
        <li>
          <strong>Drivers:</strong> the profile is kept while the restaurant
          has the driver on its team. When the restaurant removes them, we
          delete their profile, the link to their phone, their notifications,
          their cash hand-ins and their alerts, and the app loses access. The
          orders they delivered (with their name, the photo and the route)
          remain in the restaurant&apos;s order history. If you are a driver
          and want us to delete that data too, write to us at{" "}
          <a href="mailto:hello@menius.app">hello@menius.app</a>.
        </li>
        <li>
          <strong>Security logs:</strong> retained for 30 days.
        </li>
      </ul>

      <h2>6. Security</h2>
      <p>We implement industry-standard security measures, including:</p>
      <ul>
        <li>Encryption in transit (HTTPS/TLS) and at rest.</li>
        <li>Secure authentication with JWT tokens.</li>
        <li>
          Row Level Security (RLS) in the database for data isolation between
          restaurants.
        </li>
        <li>Rate limiting on public endpoints.</li>
        <li>Passwords encrypted with bcrypt (managed by Supabase Auth).</li>
        <li>Security headers (CSP, X-Frame-Options, etc.).</li>
      </ul>

      <h2>7. Your Rights</h2>
      <p>Depending on your location, you may have the following rights:</p>
      <ul>
        <li>
          <strong>Access:</strong> request a copy of your personal data.
        </li>
        <li>
          <strong>Rectification:</strong> correct inaccurate or incomplete data.
        </li>
        <li>
          <strong>Deletion:</strong> request deletion of your data (&ldquo;right
          to be forgotten&rdquo;).
        </li>
        <li>
          <strong>Portability:</strong> receive your data in a structured,
          readable format.
        </li>
        <li>
          <strong>Objection:</strong> object to the processing of your data for
          certain purposes.
        </li>
        <li>
          <strong>Withdraw consent:</strong> when processing is based on your
          consent.
        </li>
      </ul>
      <p>
        To exercise any of these rights, contact us at{" "}
        <a href="mailto:hello@menius.app">hello@menius.app</a>.
      </p>

      <h2>8. California Residents (CCPA)</h2>
      <p>
        If you are a California resident, you have additional rights under the
        California Consumer Privacy Act (CCPA), including the right to know what
        data we collect, the right to deletion, and the right not to be
        discriminated against for exercising your rights. We do not sell
        personal information.
      </p>

      <h2>9. Virginia Residents</h2>
      <p>
        We comply with the Virginia Consumer Data Protection Act (VCDPA),
        including the right to access, correct, delete, and port your personal
        data, as well as the right to opt out of targeted advertising or the
        sale of personal data. To exercise these rights, contact us at{" "}
        <a href="mailto:hello@menius.app">hello@menius.app</a>.
      </p>

      <h2>10. Minors</h2>
      <p>
        MENIUS is not directed at children under 13 years of age. We do not
        knowingly collect information from minors. If we discover that we have
        collected data from a minor, we will delete it immediately.
      </p>

      <h2>11. Changes to This Policy</h2>
      <p>
        We may update this policy periodically. We will notify you of
        significant changes by email or through a notice on the platform. The
        &ldquo;last updated&rdquo; date at the top of this page indicates when
        the most recent revision was made.
      </p>

      <h2>12. Contact</h2>
      <p>
        If you have questions about this Privacy Policy, you can contact us at:
      </p>
      <ul>
        <li>
          <strong>Company:</strong> MENIUS LLC
        </li>
        <li>
          <strong>Address:</strong> 8401 Mayland Dr, Ste S, Henrico, VA 23294,
          USA
        </li>
        <li>
          <strong>Email:</strong>{" "}
          <a href="mailto:hello@menius.app">hello@menius.app</a>
        </li>
        <li>
          <strong>Website:</strong> <a href="https://menius.app">menius.app</a>
        </li>
      </ul>
    </div>
  );
}

export function PrivacyPolicyContent({ locale, tone = "dark" }: { locale: "es" | "en"; tone?: "dark" | "light" }) {
  const className = tone === "light" ? LEGAL_PROSE_LIGHT : DARK;
  return locale === "en" ? <ContentEn className={className} /> : <ContentEs className={className} />;
}

/**
 * El mismo texto como elemento (un <div> con los h2/p/ul como hijos directos),
 * para la plantilla Documento de /privacy (V2LegalDoc), que lo reparte en
 * secciones. Las tiendas siguen usando PrivacyPolicyContent.
 */
export function privacyPolicyElement(locale: "es" | "en") {
  return locale === "en" ? ContentEn({ className: "" }) : ContentEs({ className: "" });
}
