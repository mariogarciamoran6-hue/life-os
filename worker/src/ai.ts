/**
 * Capa de proveedor de IA. Toda la app habla con esta interfaz, de modo que se puede
 * cambiar Workers AI por otro proveedor (OpenAI, Anthropic, Deepgram...) sin tocar el resto.
 */

export interface AIProvider {
  readonly name: string;
  transcribe(audio: Uint8Array, mime: string): Promise<string>;
  json(system: string, user: string, schema: object): Promise<unknown>;
  text(system: string, user: string): Promise<string>;
}

export interface WorkersAIBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

/** Extrae el primer objeto JSON de una respuesta (por si el modelo añade texto alrededor). */
export function parseJSONLoose(raw: unknown): unknown {
  if (raw && typeof raw === 'object') return raw;
  const s = String(raw ?? '');
  try {
    return JSON.parse(s);
  } catch {
    const start = s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(s.slice(start, end + 1));
    throw new Error('La IA no devolvió un JSON válido');
  }
}

export class WorkersAI implements AIProvider {
  readonly name: string;
  constructor(
    private ai: WorkersAIBinding,
    private transcribeModel: string,
    private textModel: string,
  ) {
    this.name = `Cloudflare Workers AI (${transcribeModel} + ${textModel})`;
  }

  async transcribe(audio: Uint8Array, _mime: string): Promise<string> {
    const res = (await this.ai.run(this.transcribeModel, {
      audio: toBase64(audio),
      language: 'es',
      task: 'transcribe',
      vad_filter: true,
    })) as { text?: string };
    return (res?.text ?? '').trim();
  }

  async json(system: string, user: string, schema: object): Promise<unknown> {
    const res = (await this.ai.run(this.textModel, {
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_schema', json_schema: schema },
      max_tokens: 2500,
      temperature: 0.2,
    })) as { response?: unknown };
    return parseJSONLoose(res?.response);
  }

  async text(system: string, user: string): Promise<string> {
    const res = (await this.ai.run(this.textModel, {
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      max_tokens: 1200,
      temperature: 0.2,
    })) as { response?: unknown };
    return String(res?.response ?? '').trim();
  }
}
