import crypto from 'node:crypto';
import { db } from './db.ts';
import { hashPassword } from './auth.ts';

export function seedUsersIfEmpty() {
  const userCount = db.prepare(`SELECT COUNT(*) as count FROM users`).get() as { count: number };
  if (userCount.count > 0) return;

  const now = new Date().toISOString();
  const insertUser = db.prepare(`
    INSERT INTO users (id, name, email, title, global_role, password_hash, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);
  const grantAccess = db.prepare(`
    INSERT OR IGNORE INTO user_client_access (user_id, client_id) VALUES (?, ?)
  `);

  // 1. Admin (Growth & Content Manager)
  insertUser.run(
    'usr_admin',
    'Pablo · Growth & Content Manager',
    'admin@grillastudio.cl',
    'Growth & Content Manager',
    'admin',
    hashPassword('Admin2026!'),
    now
  );

  // 2. Single-company manager (Servimec only)
  const servimecExists = db.prepare(`SELECT id FROM clients WHERE id = 'cli_servimec'`).get();
  if (servimecExists) {
    insertUser.run(
      'usr_angela',
      'Ángela Reyes',
      'angela@servimec.cl',
      'Encargada Comercial',
      'client',
      hashPassword('Servimec2026!'),
      now
    );
    grantAccess.run('usr_angela', 'cli_servimec');
  }

  // 3. Holding user (multi-company access: Servimec + Aurea)
  const aureaExists = db.prepare(`SELECT id FROM clients WHERE id = 'cli_aurea'`).get();
  if (servimecExists && aureaExists) {
    insertUser.run(
      'usr_holding',
      'Dirección Holding',
      'holding@grupo.cl',
      'Director de Grupo',
      'client',
      hashPassword('Holding2026!'),
      now
    );
    grantAccess.run('usr_holding', 'cli_servimec');
    grantAccess.run('usr_holding', 'cli_aurea');
  }
}

export function seedDatabaseIfEmpty() {
  const countRow = db.prepare('SELECT COUNT(*) as count FROM clients').get() as { count: number };
  if (countRow.count > 0) {
    // Upgrade seeded demo carousels smoothly if they still only have 1 slide
    const upgradeSlide = (postId: string, slides: string[]) => {
      const row = db
        .prepare(`SELECT media_urls FROM posts WHERE id = ?`)
        .get(postId) as { media_urls?: string } | undefined;
      if (!row) return;
      try {
        const parsed = JSON.parse(row.media_urls || '[]');
        if (Array.isArray(parsed) && parsed.length <= 1) {
          db.prepare(`UPDATE posts SET media_urls = ?, image_url = ? WHERE id = ?`).run(
            JSON.stringify(slides),
            slides[0],
            postId
          );
        }
      } catch {
        // ignore invalid json
      }
    };

    upgradeSlide('post_sv_2', [
      '/seed/servimec-aceite.svg',
      '/seed/servimec-aceite-2.svg',
      '/seed/servimec-aceite-3.svg',
      '/seed/servimec-aceite-4.svg',
    ]);
    upgradeSlide('post_au_1', [
      '/seed/aurea-luminosa.svg',
      '/seed/aurea-luminosa-2.svg',
      '/seed/aurea-luminosa-3.svg',
    ]);

    // Backfill Brand DNA & official logo/icon for seeded demo companies if empty
    db.prepare(
      `UPDATE clients SET
        industry = CASE WHEN industry = 'Automotriz & Lubricentro' THEN 'Servicio Automotriz & Mantenciones' ELSE industry END,
        logo_url = COALESCE(NULLIF(logo_url, ''), '/uploads/servimec-logo.png'),
        icon_url = COALESCE(NULLIF(icon_url, ''), '/uploads/servimec-icon.png'),
        brand_voice = COALESCE(NULLIF(brand_voice, ''), ?),
        target_audience = COALESCE(NULLIF(target_audience, ''), ?),
        services = COALESCE(NULLIF(services, ''), ?),
        default_cta = COALESCE(NULLIF(default_cta, ''), ?),
        brand_rules = COALESCE(NULLIF(brand_rules, ''), ?)
       WHERE id = 'cli_servimec'`
    ).run(
      'Cercano, serio, profesional y confiable, sin tecnicismos innecesarios',
      'Vecinos y conductores de Padre Hurtado, Peñaflor, Talagante, Maipú y alrededores',
      'servicios automotrices, mantenciones por kilometraje, cambio de lubricantes y diagnóstico preventivo',
      'Visítanos en Av. Santa Herminia 618, Padre Hurtado o escríbenos por DM / WhatsApp para agendar tu hora.',
      'Usar siempre el nombre oficial "Servicio Automotriz Servimec". Evitar el nombre antiguo "Lubricentro Servimec".'
    );

    db.prepare(
      `UPDATE clients SET
        brand_voice = COALESCE(NULLIF(brand_voice, ''), ?),
        target_audience = COALESCE(NULLIF(target_audience, ''), ?),
        services = COALESCE(NULLIF(services, ''), ?),
        default_cta = COALESCE(NULLIF(default_cta, ''), ?),
        brand_rules = COALESCE(NULLIF(brand_rules, ''), ?)
       WHERE id = 'cli_aurea'`
    ).run(
      'Cálido, elegante, sereno y con respaldo médico basado en evidencia',
      'Mujeres y hombres de 28 a 55 años en Providencia y Santiago que buscan resultados naturales',
      'bioestimulación suave, limpieza dermatológica profunda, armonización facial natural y fotoprotección clínica',
      'Agenda tu evaluación médica personalizada en Providencia escribiéndonos por DM.',
      'Enfatizar siempre naturalidad, seguridad clínica y seguimiento médico; evitar promesas exageradas.'
    );
    return;
  }

  const now = new Date().toISOString();

  const insertClient = db.prepare(`
    INSERT INTO clients (
      id, name, handle, industry, location, brand_color, logo_initials,
      logo_url, icon_url, contact_name, share_token, agency_note,
      brand_voice, target_audience, services, default_cta, brand_rules, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertPost = db.prepare(`
    INSERT INTO posts (
      id, client_id, title, scheduled_date, scheduled_time, platform, format,
      pillar, copy, hashtags, image_url, media_urls, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertComment = db.prepare(`
    INSERT INTO comments (
      id, post_id, author_name, author_role, body, resolved, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  // Client 1: Servimec (based directly on the user's real spreadsheet!)
  const servimecId = 'cli_servimec';
  insertClient.run(
    servimecId,
    'Servimec Servicio Automotriz',
    '@servimec.cl',
    'Automotriz & Mantenciones',
    'Padre Hurtado, RM',
    '#1D4ED8',
    'SV',
    '/uploads/servimec-logo.png',
    '/uploads/servimec-icon.png',
    'Equipo Servimec',
    'servimec-automotriz',
    '¡Hola equipo Servimec! Aquí tienen lista la propuesta de grilla editorial de noviembre. Pueden revisar cada pieza en vista previa, aprobar en un clic o dejarnos sus observaciones directamente sobre cada publicación.',
    'Cercano, serio, profesional y confiable, sin tecnicismos innecesarios',
    'Vecinos y conductores de Padre Hurtado, Peñaflor, Talagante, Maipú y alrededores',
    'servicios automotrices, mantenciones por kilometraje, cambio de lubricantes y diagnóstico preventivo',
    'Visítanos en Av. Santa Herminia 618, Padre Hurtado o escríbenos por DM / WhatsApp para agendar tu hora.',
    'Usar siempre el nombre oficial "Servicio Automotriz Servimec". Evitar el nombre antiguo "Lubricentro Servimec".',
    now
  );

  const p1 = 'post_sv_1';
  insertPost.run(
    p1,
    servimecId,
    'Lanzamiento — Pronto tendremos novedades',
    '2026-11-17',
    '18:30',
    'instagram',
    'post',
    'Lanzamiento',
    '¡Muy pronto tendremos novedades!\n\nEn Servicio Automotriz Servimec queremos convertirnos en una alternativa confiable para los vecinos de Padre Hurtado y sectores cercanos, entregando un servicio automotriz serio, profesional y de calidad.\n\nNos especializamos en servicios automotrices, mantenciones y cambio de lubricantes, con un enfoque cercano y responsable para que tu vehículo reciba el cuidado que necesita.\n\nSi eres de Padre Hurtado, Peñaflor, Talagante, Maipú o alrededores, muy pronto podrás conocer más sobre todo lo que estamos preparando para ti.\n\n¡Síguenos y mantente atento a nuestras próximas publicaciones!',
    '#Servimec #ServicioAutomotriz #PadreHurtado #Peñaflor #Talagante #Maipu #MantencionAutomotriz',
    '/seed/servimec-novedades.svg',
    JSON.stringify(['/seed/servimec-novedades.svg']),
    'changes_requested',
    '2026-11-14T15:00:00.000Z',
    '2026-11-15T11:20:00.000Z'
  );

  insertComment.run(
    crypto.randomUUID(),
    p1,
    'Equipo Servimec',
    'client',
    'El logo que dice Lubricentro ya no va (es el antiguo), hay uno que dice servicio automotriz. Por favor actualizarlo en la esquina superior izquierda y en el texto central.',
    0,
    '2026-11-15T11:20:00.000Z'
  );

  insertComment.run(
    crypto.randomUUID(),
    p1,
    'Growth & Content Manager',
    'manager',
    '¡Anotado! Ya actualizamos el copy a "Servicio Automotriz Servimec" y estamos ajustando el arte con el logo oficial nuevo para subir la v2 hoy por la tarde.',
    0,
    '2026-11-15T14:05:00.000Z'
  );

  const p2 = 'post_sv_2';
  const aceiteSlides = [
    '/seed/servimec-aceite.svg',
    '/seed/servimec-aceite-2.svg',
    '/seed/servimec-aceite-3.svg',
    '/seed/servimec-aceite-4.svg',
  ];
  insertPost.run(
    p2,
    servimecId,
    '¿Cada cuántos km cambiar el aceite?',
    '2026-11-19',
    '19:00',
    'instagram',
    'carrusel',
    'Educativo',
    'Tu motor habla, pero muchas veces lo escuchamos tarde.\n\nEl cambio de aceite y filtros a tiempo no es un gasto: es el seguro de vida más económico para tu vehículo.\n\nDesliza para conocer las 3 señales clave de que tu auto ya pide mantención preventiva:\n1. Superaste los 10.000 km o 12 meses.\n2. El aceite se ve oscuro o espeso en la varilla.\n3. Notas mayor consumo de combustible o vibración en frío.\n\nAgenda tu diagnóstico preventivo en Padre Hurtado escribiéndonos por DM.',
    '#CambioDeAceite #MantencionPreventiva #Servimec #AutosChile #PadreHurtado',
    aceiteSlides[0],
    JSON.stringify(aceiteSlides),
    'approved',
    '2026-11-14T15:10:00.000Z',
    '2026-11-16T09:30:00.000Z'
  );

  insertComment.run(
    crypto.randomUUID(),
    p2,
    'Equipo Servimec',
    'client',
    'Excelente enfoque educativo, claro y directo. Aprobado sin cambios.',
    1,
    '2026-11-16T09:30:00.000Z'
  );

  const p3 = 'post_sv_3';
  insertPost.run(
    p3,
    servimecId,
    'Conoce nuestro taller y equipo técnico',
    '2026-11-22',
    '12:30',
    'instagram',
    'reel',
    'Confianza',
    'Detrás de cada vehículo que entra a Servimec hay procesos transparentes, herramientas de diagnóstico precisas y un equipo que cuida tu auto como si fuera propio.\n\nTe invitamos a recorrer nuestras instalaciones en Padre Hurtado: boxes amplios, lubricantes certificados y atención personalizada sin letra chica.\n\n¿Cuándo fue tu última revisión general? Cuéntanos en los comentarios.',
    '#TallerAutomotriz #Confianza #PadreHurtado #ServimecChile #ReelsChile',
    '/seed/servimec-taller.svg',
    JSON.stringify(['/seed/servimec-taller.svg']),
    'pending',
    '2026-11-14T15:20:00.000Z',
    '2026-11-14T15:20:00.000Z'
  );

  const p4 = 'post_sv_4';
  insertPost.run(
    p4,
    servimecId,
    'Checklist pre-viaje fin de semana largo',
    '2026-11-25',
    '18:00',
    'facebook',
    'post',
    'Educativo',
    '¿Saldrás de Santiago este fin de semana? Antes de tomar la ruta, revisa estos 5 puntos críticos:\n\n• Nivel de lubricante y refrigerante\n• Estado de frenos y pastillas\n• Presión y desgaste de neumáticos (incluido el de repuesto)\n• Luces altas, bajas e intermitentes\n• Batería y plumillas\n\nEn Servimec realizamos inspección rápida pre-viaje para que manejes tranquilo con tu familia.',
    '#SeguridadVial #ViajeSeguro #ServicioAutomotriz #PadreHurtado #Talagante',
    '/seed/servimec-checklist.svg',
    JSON.stringify(['/seed/servimec-checklist.svg']),
    'pending',
    '2026-11-14T15:30:00.000Z',
    '2026-11-14T15:30:00.000Z'
  );

  const p5 = 'post_sv_5';
  insertPost.run(
    p5,
    servimecId,
    'Mantención por kilometraje sin perder garantía',
    '2026-11-28',
    '11:00',
    'instagram',
    'carrusel',
    'Promoción',
    '¿Sabías que puedes hacer la mantención por kilometraje de tu vehículo con repuestos y lubricantes homologados a un precio justo?\n\nTrabajamos bajo pauta de fabricante para cuidar el rendimiento, el consumo y el valor de reventa de tu auto.\n\nCotiza tu mantención de 10.000, 20.000 o 50.000 km enviándonos marca, modelo y año por WhatsApp.',
    '#MantencionPorKilometraje #Servimec #MecanicaProfesional #Maipu #PadreHurtado',
    '/seed/servimec-kilometraje.svg',
    JSON.stringify(['/seed/servimec-kilometraje.svg']),
    'approved',
    '2026-11-14T15:40:00.000Z',
    '2026-11-16T16:00:00.000Z'
  );

  const p6 = 'post_sv_6';
  insertPost.run(
    p6,
    servimecId,
    'Anuncio apertura de agenda diciembre',
    '2026-11-12',
    '18:00',
    'facebook',
    'post',
    'Comunidad',
    '¡Gracias vecinos de Padre Hurtado y alrededores por la increíble recepción!\n\nYa abrimos los primeros cupos de diagnóstico y cambio de aceite para fines de noviembre y diciembre. Reserva tu hora con anticipación y evita esperas.',
    '#Servimec #PadreHurtado #AgendaAbierta',
    '/seed/servimec-agenda.svg',
    JSON.stringify(['/seed/servimec-agenda.svg']),
    'published',
    '2026-11-10T10:00:00.000Z',
    '2026-11-12T18:00:00.000Z'
  );

  // Client 2: Aurea Clínica Estética (shows multi-company capability)
  const aureaId = 'cli_aurea';
  insertClient.run(
    aureaId,
    'Aurea Clínica Estética',
    '@aureaclinica.cl',
    'Salud & Estética',
    'Providencia, Santiago',
    '#9F6B49',
    'AU',
    '',
    '',
    'Dra. Camila Rojas',
    'aurea-clinica-estetica',
    'Hola Dra. Camila y equipo Aurea. Compartimos la planificación editorial de noviembre con foco en armonización natural y cuidado solar pre-verano.',
    'Cálido, elegante, sereno y con respaldo médico basado en evidencia',
    'Mujeres y hombres de 28 a 55 años en Providencia y Santiago que buscan resultados naturales',
    'bioestimulación suave, limpieza dermatológica profunda, armonización facial natural y fotoprotección clínica',
    'Agenda tu evaluación médica personalizada en Providencia escribiéndonos por DM.',
    'Enfatizar siempre naturalidad, seguridad clínica y seguimiento médico; evitar promesas exageradas.',
    now
  );

  const aureaSlides = [
    '/seed/aurea-luminosa.svg',
    '/seed/aurea-luminosa-2.svg',
    '/seed/aurea-luminosa-3.svg',
  ];
  insertPost.run(
    'post_au_1',
    aureaId,
    'Protocolo piel luminosa pre-verano',
    '2026-11-18',
    '20:00',
    'instagram',
    'carrusel',
    'Educativo',
    'Preparar tu piel antes del verano marca toda la diferencia en hidratación y luminosidad.\n\nConoce nuestro protocolo combinado de bioestimulación suave + limpieza dermatológica profunda, diseñado por especialistas para resultados naturales y progresivos.\n\nAgenda tu evaluación personalizada en Providencia.',
    '#AureaClinica #SkincareMedico #Providencia #DermatologiaEstetica',
    aureaSlides[0],
    JSON.stringify(aureaSlides),
    'approved',
    '2026-11-13T12:00:00.000Z',
    '2026-11-15T10:00:00.000Z'
  );

  insertPost.run(
    'post_au_2',
    aureaId,
    '3 mitos sobre el protector solar diario',
    '2026-11-21',
    '19:30',
    'instagram',
    'reel',
    'Educativo',
    '¿Solo usas bloqueador cuando vas a la playa? La Dra. Camila desmiente los 3 mitos más comunes sobre fotoprotección urbana y cómo elegir la textura ideal según tu tipo de piel.\n\nGuarda este reel y compártelo con quien siempre olvida reaplicar su SPF.',
    '#Fotoproteccion #CuidadoDeLaPiel #AureaClinica #EsteticaMedica',
    '/seed/aurea-spf.svg',
    JSON.stringify(['/seed/aurea-spf.svg']),
    'pending',
    '2026-11-13T12:15:00.000Z',
    '2026-11-13T12:15:00.000Z'
  );

  insertPost.run(
    'post_au_3',
    aureaId,
    'Espacio diseñado para tu bienestar',
    '2026-11-26',
    '13:00',
    'linkedin',
    'post',
    'Marca',
    'En Aurea creemos que la medicina estética moderna combina rigor clínico, tecnología certificada y una experiencia serena desde el primer minuto.\n\nNuestro equipo médico en Providencia acompaña cada proceso con seguimiento personalizado y protocolos basados en evidencia.',
    '#MedicinaEstetica #Bienestar #AureaClinica #Salud',
    '/seed/aurea-espacio.svg',
    JSON.stringify(['/seed/aurea-espacio.svg']),
    'pending',
    '2026-11-13T12:30:00.000Z',
    '2026-11-13T12:30:00.000Z'
  );
}
