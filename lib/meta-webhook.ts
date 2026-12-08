import { getSupabaseAdmin } from "@/lib/supabase-admin";

type MetaMessage = {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
};

type MetaPayload = {
  object?: string;
  entry?: {
    changes?: {
      field?: string;
      value?: { metadata?: { phone_number_id?: string }; messages?: MetaMessage[] };
    }[];
  }[];
};

export function extraerMensajesWhatsApp(payload: unknown, phoneNumberId: string) {
  const evento = payload as MetaPayload;
  if (evento?.object !== "whatsapp_business_account") return [];

  return (evento.entry ?? []).flatMap((entry) =>
    (entry.changes ?? []).flatMap((change) => {
      if (change.field !== "messages" || change.value?.metadata?.phone_number_id !== phoneNumberId) return [];
      return (change.value.messages ?? []).flatMap((message) => {
        if (!message.id || !message.from) return [];
        const contenido = message.text?.body
          ?? message.interactive?.button_reply?.title
          ?? message.interactive?.list_reply?.title
          ?? `[${message.type ?? "adjunto"}]`;
        const timestamp = Number(message.timestamp);
        return [{
          id: message.id,
          telefono: message.from,
          tipo: message.type ?? "text",
          contenido,
          enviadoAt: Number.isFinite(timestamp) && timestamp > 0
            ? new Date(timestamp * 1000).toISOString()
            : new Date().toISOString(),
        }];
      });
    }),
  );
}

export async function registrarMensajesMeta(payload: unknown) {
  const phoneNumberId = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
  if (!phoneNumberId) throw new Error("Falta configurar el número de WhatsApp de prueba");
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Falta la conexión administrativa con Supabase");

  for (const mensaje of extraerMensajesWhatsApp(payload, phoneNumberId)) {
    let { data: conversacion, error: buscarError } = await admin
      .from("conversaciones")
      .select("id")
      .eq("canal", "WhatsApp")
      .eq("contacto_externo_id", mensaje.telefono)
      .maybeSingle();
    if (buscarError) throw buscarError;

    if (!conversacion) {
      const creada = await admin.from("conversaciones")
        .insert({ canal: "WhatsApp", contacto_externo_id: mensaje.telefono, estado: "Abierta" })
        .select("id")
        .single();
      if (creada.error?.code === "23505") {
        const existente = await admin.from("conversaciones")
          .select("id")
          .eq("canal", "WhatsApp")
          .eq("contacto_externo_id", mensaje.telefono)
          .single();
        conversacion = existente.data;
        buscarError = existente.error;
      } else {
        conversacion = creada.data;
        buscarError = creada.error;
      }
      if (buscarError || !conversacion) throw buscarError ?? new Error("No se creó la conversación");
    }

    const guardado = await admin.from("mensajes").insert({
      conversacion_id: conversacion.id,
      direccion: "Entrante",
      tipo: mensaje.tipo,
      contenido: mensaje.contenido,
      proveedor_mensaje_id: mensaje.id,
      estado_envio: "Entregado",
      enviado_at: mensaje.enviadoAt,
    });
    if (guardado.error?.code === "23505") continue;
    if (guardado.error) throw guardado.error;

    const actualizada = await admin.from("conversaciones")
      .update({ ultimo_mensaje: mensaje.contenido, ultimo_mensaje_at: mensaje.enviadoAt })
      .eq("id", conversacion.id)
      .or(`ultimo_mensaje_at.is.null,ultimo_mensaje_at.lt.${mensaje.enviadoAt}`);
    if (actualizada.error) throw actualizada.error;
  }
}
