import type { Env } from './types';

export interface ClientBrandProfile {
  name: string;
  handle: string;
  industry: string;
  location: string;
  brand_voice: string;
  target_audience: string;
  services: string;
  default_cta: string;
  brand_rules: string;
}

export interface CopyGenerationInput {
  client: ClientBrandProfile;
  title: string;
  platform: string;
  format: string;
  pillar: string;
  media_urls: string[];
  length: 'short' | 'medium' | 'long';
  extra_instructions?: string;
  current_copy?: string;
  variation?: number;
}

export interface CopyGenerationOutput {
  copy: string;
  hashtags: string;
  engine:
    | 'gemini-vision'
    | 'gemini-text'
    | 'groq-vision'
    | 'groq-text'
    | 'openrouter-vision'
    | 'openrouter-text'
    | 'editorial-local';
  readImagesCount: number;
  note?: string;
}

function cleanHashtagWord(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '');
}

function buildSmartHashtags(client: ClientBrandProfile, pillar: string, title: string): string {
  const tags = new Set<string>();

  const brandWord = cleanHashtagWord(client.name.split(/\s+/)[0] || '');
  if (brandWord.length >= 3) tags.add(`#${brandWord}`);

  const fullBrand = cleanHashtagWord(client.name);
  if (fullBrand.length >= 4 && fullBrand.length <= 24) tags.add(`#${fullBrand}`);

  for (const part of client.industry.split(/[,/&·-]+/)) {
    const w = cleanHashtagWord(part);
    if (w.length >= 4 && w.length <= 22) tags.add(`#${w}`);
  }

  for (const part of client.location.split(/[,/·-]+/)) {
    const w = cleanHashtagWord(part);
    if (w.length >= 3 && w.length <= 20 && w.toUpperCase() !== 'RM') {
      tags.add(`#${w}`);
    }
  }

  for (const part of client.target_audience.split(/[,/·-]+/)) {
    const tokens = part.trim().split(/\s+/);
    if (tokens.length <= 2) {
      const w = cleanHashtagWord(part);
      if (w.length >= 5 && w.length <= 18) tags.add(`#${w}`);
    }
  }

  const pillarTag = cleanHashtagWord(pillar);
  if (pillarTag.length >= 4) tags.add(`#${pillarTag}`);

  const stop = new Set([
    'para', 'como', 'sobre', 'nuestro', 'nuestra', 'este', 'esta', 'conoce',
    'cada', 'semana', 'largo', 'muy', 'pronto', 'tendremos', 'sin', 'con', 'los', 'las',
  ]);
  for (const word of title.split(/\s+/)) {
    const w = cleanHashtagWord(word);
    if (w.length >= 5 && !stop.has(w.toLowerCase())) {
      tags.add(`#${w.charAt(0).toUpperCase()}${w.slice(1)}`);
    }
    if (tags.size >= 8) break;
  }

  return Array.from(tags).slice(0, 7).join(' ');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function resolveWorkerImagePart(
  env: Env,
  url: string,
  origin: string
): Promise<{ mimeType: string; data: string } | null> {
  try {
    const ext = url.split('?')[0].split('.').pop()?.toLowerCase() || '';
    const mimeMap: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
    };
    const mimeType = mimeMap[ext];
    if (!mimeType) return null;

    let buffer: ArrayBuffer | null = null;
    if (url.startsWith('/uploads/')) {
      const key = url.slice('/uploads/'.length);
      if (!key || key.includes('/')) return null;
      const obj = await env.MEDIA.get(key);
      if (!obj || obj.size > 6 * 1024 * 1024) return null;
      buffer = await obj.arrayBuffer();
    } else if (url.startsWith('/seed/')) {
      const assetRes = await env.ASSETS.fetch(new Request(`${origin}${url}`));
      if (!assetRes.ok) return null;
      const arr = await assetRes.arrayBuffer();
      if (arr.byteLength > 6 * 1024 * 1024) return null;
      buffer = arr;
    }

    if (!buffer) return null;
    return { mimeType, data: arrayBufferToBase64(buffer) };
  } catch {
    return null;
  }
}

function buildEditorialPrompt(input: CopyGenerationInput): string {
  const {
    client,
    title,
    platform,
    format,
    pillar,
    media_urls,
    length,
    extra_instructions,
    current_copy,
  } = input;

  const lengthGuide =
    length === 'short'
      ? 'breve y directo (40 a 75 palabras, 2 párrafos cortos)'
      : length === 'long'
        ? 'completo y estructurado (130 a 200 palabras, con viñetas claras si aporta valor)'
        : 'equilibrado y escaneable (80 a 130 palabras, 3 párrafos bien espaciados)';

  const slideContext =
    media_urls.length > 1
      ? `Esta publicación es un CARRUSEL de ${media_urls.length} láminas (invita naturalmente a deslizar si aporta).`
      : format === 'reel'
        ? 'Esta publicación es un REEL / VIDEO corto (abre con un gancho potente en la primera línea).'
        : `Formato: ${format}.`;

  return `Eres un Growth & Content Manager senior redactando copys de redes sociales en español natural de Latinoamérica (cercano, profesional, persuasivo, sin clichés robóticos ni exageraciones).

MANUAL DE MARCA DE LA EMPRESA:
- Nombre oficial: ${client.name}
- Cuenta: ${client.handle || 'No especificada'}
- Rubro: ${client.industry || 'No especificado'}
- Ubicación: ${client.location || 'No especificada'}
- Servicios / Propuesta de valor: ${client.services || 'No especificados'}
- Público objetivo: ${client.target_audience || 'Clientes locales y digitales'}
- Tono de voz: ${client.brand_voice || 'Profesional, cercano y confiable'}
- Llamado a la acción / Dirección habitual: ${client.default_cta || 'Invitar a escribir por DM o seguir la cuenta'}
- Reglas estrictas de marca (OBLIGATORIO respetar): ${client.brand_rules || 'Ninguna restricción adicional'}

DETALLES DE ESTA PUBLICACIÓN:
- Tema / Título: ${title || 'Publicación de marca'}
- Canales donde se publicará: ${platform}
- ${slideContext}
- Pilar de contenido: ${pillar}
- Extensión deseada: ${lengthGuide}
${extra_instructions ? `- Enfoque / indicaciones del manager: ${extra_instructions}` : ''}
${current_copy?.trim() ? `- Borrador / texto base actual (úsalo como referencia o mejóralo manteniendo su intención):\n"""\n${current_copy.trim().slice(0, 1000)}\n"""` : ''}

INSTRUCCIONES CLAVE:
1. Si se adjuntan imágenes de la publicación (o láminas de carrusel), LEE con atención los textos, títulos, datos, dirección, servicios o pasos que aparecen en las imágenes y crea un copy que los complemente estratégicamente (sin copiar todo literal).
2. Respeta al 100% las "Reglas estrictas de marca" (por ejemplo, nunca uses nombres antiguos prohibidos).
3. Abre con un gancho (hook) claro y atractivo. Usa saltos de línea limpios para lectura rápida en móvil. Evita exceso de emojis (máx. 2–3 solo si el tono lo permite).
4. Cierra con un llamado a la acción natural coherente con la empresa.
5. Responde ÚNICAMENTE con un JSON válido con esta forma exacta (sin texto adicional fuera del JSON):
{"copy": "texto completo con saltos de linea \\n\\n", "hashtags": "#Tag1 #Tag2 #Tag3 #Tag4 #Tag5"}`;
}

function parseJsonCopyResponse(
  rawText: string,
  client: ClientBrandProfile,
  pillar: string,
  title: string
): { copy: string; hashtags: string } {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  try {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
    const parsed = JSON.parse(slice) as { copy?: string; hashtags?: string };
    if (parsed.copy && parsed.copy.trim()) {
      return {
        copy: parsed.copy.trim(),
        hashtags: (parsed.hashtags || buildSmartHashtags(client, pillar, title)).trim(),
      };
    }
  } catch {
    // fallback if model returned plain text
  }

  return {
    copy: cleaned,
    hashtags: buildSmartHashtags(client, pillar, title),
  };
}

export async function generateWithGemini(
  env: Env,
  origin: string,
  apiKey: string,
  model: string,
  input: CopyGenerationInput
): Promise<CopyGenerationOutput> {
  const prompt = buildEditorialPrompt(input);
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: prompt },
  ];

  let readImagesCount = 0;
  for (const url of input.media_urls.slice(0, 6)) {
    const imgPart = await resolveWorkerImagePart(env, url, origin);
    if (imgPart) {
      parts.push({ inlineData: imgPart });
      readImagesCount++;
    }
  }

  const callModel = async (targetModel: string) => {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      targetModel
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    return fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.78,
          responseMimeType: 'application/json',
        },
      }),
    });
  };

  const candidates = Array.from(
    new Set([
      model,
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-flash-latest',
      'gemini-flash-lite-latest',
    ])
  );

  let res: Response | null = null;
  let lastErrText = '';
  let usedModel = model;

  for (const candidate of candidates) {
    usedModel = candidate;
    const attempt = await callModel(candidate);
    if (attempt.ok) {
      res = attempt;
      break;
    }
    lastErrText = await attempt.text();
    // Retry next free Gemini model automatically on transient overload (503), rate limit (429), or deprecated alias (404)
    if (attempt.status === 503 || attempt.status === 429 || attempt.status === 404) {
      res = attempt;
      continue;
    }
    res = attempt;
    break;
  }

  if (!res || !res.ok) {
    throw new Error(
      `Gemini API (${res?.status ?? 500}): ${lastErrText.slice(0, 220)}`
    );
  }

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };

  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
  if (!rawText) throw new Error('Gemini no devolvió texto.');

  const parsed = parseJsonCopyResponse(rawText, input.client, input.pillar, input.title);
  return {
    ...parsed,
    engine: readImagesCount > 0 ? 'gemini-vision' : 'gemini-text',
    readImagesCount,
    ...(usedModel !== model
      ? { note: `Redactado con ${usedModel} (respaldo automático ante alta demanda).` }
      : {}),
  };
}

export async function generateWithOpenAICompatible(opts: {
  env: Env;
  origin: string;
  provider: 'groq' | 'openrouter';
  endpoint: string;
  apiKey: string;
  model: string;
  input: CopyGenerationInput;
  maxImages?: number;
}): Promise<CopyGenerationOutput> {
  const { env, origin, provider, endpoint, apiKey, model, input, maxImages = 4 } = opts;
  const prompt = buildEditorialPrompt(input);

  const contentParts: Array<
    { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
  > = [{ type: 'text', text: prompt }];

  let readImagesCount = 0;
  for (const url of input.media_urls.slice(0, maxImages)) {
    const imgPart = await resolveWorkerImagePart(env, url, origin);
    if (imgPart) {
      contentParts.push({
        type: 'image_url',
        image_url: { url: `data:${imgPart.mimeType};base64,${imgPart.data}` },
      });
      readImagesCount++;
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = origin;
    headers['X-Title'] = 'PH Studio';
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.78,
      messages: [
        {
          role: 'user',
          content: readImagesCount > 0 ? contentParts : prompt,
        },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`${provider.toUpperCase()} API (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const rawText = data.choices?.[0]?.message?.content?.trim() || '';
  if (!rawText) throw new Error(`${provider} no devolvió texto.`);

  const parsed = parseJsonCopyResponse(rawText, input.client, input.pillar, input.title);
  return {
    ...parsed,
    engine:
      provider === 'groq'
        ? readImagesCount > 0
          ? 'groq-vision'
          : 'groq-text'
        : readImagesCount > 0
          ? 'openrouter-vision'
          : 'openrouter-text',
    readImagesCount,
  };
}

function lcFirst(str: string): string {
  const s = str.trim();
  if (!s) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}

export function generateLocalEditorialCopy(input: CopyGenerationInput): CopyGenerationOutput {
  const {
    client,
    title,
    platform,
    format,
    pillar,
    media_urls,
    length,
    extra_instructions,
    variation = 0,
  } = input;

  const brand = client.name;
  const location = client.location || 'tu sector';
  const services = lcFirst(
    client.services || `soluciones profesionales en ${client.industry || 'nuestra especialidad'}`
  );
  const audience = lcFirst(client.target_audience || `los vecinos y clientes de ${location}`);
  const cta =
    client.default_cta ||
    (platform.includes('linkedin')
      ? 'Escríbenos por mensaje directo para conocer más sobre cómo podemos ayudarte.'
      : `Escríbenos por DM o síguenos en ${client.handle || brand} para enterarte de todas nuestras novedades.`);
  const topic = title.trim() || `novedades en ${brand}`;
  const isCarousel = format === 'carrusel' || media_urls.length > 1;
  const slideHint = isCarousel
    ? `Desliza las ${Math.max(media_urls.length, 2)} láminas para ver cada detalle paso a paso.`
    : format === 'reel'
      ? 'Mira el video completo y guárdalo para tenerlo siempre a mano.'
      : '';

  const pKey = pillar.toLowerCase();
  const v = Math.abs(variation) % 3;

  let hook = '';
  let body = '';
  let valueBlock = '';

  if (pKey.includes('lanzamiento')) {
    const hooks = [
      `¡Tenemos excelentes noticias para ${audience}!`,
      `${topic}: una nueva etapa comienza en ${brand}.`,
      `Queremos invitarte a conocer lo nuevo de ${brand} en ${location}.`,
    ];
    hook = hooks[v];
    body = `En ${brand} nos preparamos para convertirnos en tu alternativa confiable en ${location}, combinando cercanía, respaldo técnico y estándares reales de calidad.`;
    valueBlock = `Nos especializamos en ${services}, en un espacio pensado para atenderte con transparencia y dedicación desde el primer minuto.`;
  } else if (pKey.includes('educativo')) {
    const hooks = [
      `${topic} — lo que realmente necesitas saber antes de decidir.`,
      `Pequeños hábitos que marcan una gran diferencia: hoy hablamos de ${topic.toLowerCase()}.`,
      `¿Sabías esto sobre ${topic.toLowerCase()}? En ${brand} te lo explicamos en simple.`,
    ];
    hook = hooks[v];
    body = `Muchas veces postergamos el cuidado preventivo hasta que aparece un problema mayor. Por eso compartimos esta guía práctica pensada para ${audience}.`;
    valueBlock = `En ${brand} trabajamos cada día en ${services}, acompañándote con información clara y recomendaciones honestas.`;
  } else if (pKey.includes('confianza') || pKey.includes('testimonio')) {
    const hooks = [
      `Detrás de cada atención en ${brand} hay un compromiso real con la calidad.`,
      `${topic}: así trabajamos cada día en ${location}.`,
      'La tranquilidad de elegir un equipo serio y transparente no tiene precio.',
    ];
    hook = hooks[v];
    body = `Sabemos lo importante que es sentirte acompañado y bien asesorado. En ${brand} cuidamos cada detalle para que ${audience} reciban siempre un servicio claro y sin letra chica.`;
    valueBlock = `Nuestro foco en ${services} nos permite entregar resultados consistentes y atención personalizada.`;
  } else if (pKey.includes('promoci')) {
    const hooks = [
      `Aprovecha esta oportunidad en ${brand}: ${topic}.`,
      `Pensado especialmente para ${audience}: ${topic}.`,
      `¿Buscas calidad real a un precio justo en ${location}?`,
    ];
    hook = hooks[v];
    body = `En ${brand} queremos facilitar tu decisión con propuestas claras y soluciones a tu medida en ${services}.`;
    valueBlock = 'Consulta disponibilidad y reserva tu cupo con anticipación para asegurar atención sin esperas.';
  } else if (pKey.includes('comunidad')) {
    const hooks = [
      `¡Gracias ${location} por acompañarnos en cada paso!`,
      `${topic} — seguimos creciendo junto a ${audience}.`,
      `Cada conversación con ustedes nos impulsa a entregar un mejor servicio en ${brand}.`,
    ];
    hook = hooks[v];
    body = `Construir relaciones de largo plazo con nuestra comunidad es lo que más valoramos. Queremos seguir siendo tu primera opción en ${services}.`;
    valueBlock = 'Cuéntanos en los comentarios qué tema o servicio te gustaría ver en nuestras próximas publicaciones.';
  } else {
    const hooks = [
      `${topic} · ${brand}.`,
      `En ${brand} creemos en hacer las cosas bien desde el primer día.`,
      `Todo lo que necesitas saber sobre ${topic.toLowerCase()}, en un solo lugar.`,
    ];
    hook = hooks[v];
    body = `Trabajamos cada día para acercar ${services} a ${audience}, con un enfoque cercano, profesional y transparente.`;
    valueBlock = `En ${location}, nuestro equipo está listo para orientarte y resolver tus dudas.`;
  }

  const extraLine = extra_instructions?.trim()
    ? `Además: ${extra_instructions.trim().replace(/\.$/, '')}.`
    : '';

  const sections: string[] = [hook];

  if (length === 'short') {
    sections.push(body);
    if (extraLine) sections.push(extraLine);
    if (slideHint) sections.push(slideHint);
    sections.push(cta);
  } else if (length === 'long') {
    sections.push(body);
    sections.push(valueBlock);
    if (extraLine) sections.push(extraLine);
    if (slideHint) sections.push(slideHint);
    sections.push(
      `¿Por qué elegir ${brand}?\n• Atención cercana y profesional en ${location}\n• Especialistas en ${services}\n• Compromiso transparente pensado para ${audience}`
    );
    sections.push(cta);
  } else {
    sections.push(body);
    sections.push(extraLine || valueBlock);
    if (slideHint) sections.push(slideHint);
    sections.push(cta);
  }

  return {
    copy: sections.filter(Boolean).join('\n\n'),
    hashtags: buildSmartHashtags(client, pillar, title),
    engine: 'editorial-local',
    readImagesCount: 0,
    note:
      media_urls.length > 0
        ? 'Redactado con el Motor Editorial local (sin clave). Conecta una API gratuita de Google Gemini o Groq en "Motor de Redacción" para que la IA también lea las imágenes subidas.'
        : 'Redactado con el Motor Editorial local usando el Manual de Marca.',
  };
}
