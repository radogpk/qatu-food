import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { localConnection } from "./db.mjs";

function derivarClave(raw) {
  return createHash("sha256").update(raw).digest();
}

function cifrar(plano, clave) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", clave, iv);
  const cifrado = Buffer.concat([cipher.update(plano), cipher.final()]);
  return { cifrado, iv, tag: cipher.getAuthTag() };
}

function descifrar(cifrado, iv, tag, clave) {
  const decipher = createDecipheriv("aes-256-gcm", clave, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(cifrado), decipher.final()]);
}

/**
 * 037 A3 · Re-cifra todos los documentos de repartidores y secretos TOTP de Admin
 * desde `claveActual` hacia `claveNueva` dentro de una sola transacción.
 */
export async function rotarClaveDocumentos(pool, claveActual, claveNueva) {
  if (!claveActual || String(claveActual).trim().length < 32) {
    throw new Error("QATU_CLAVE_DOCUMENTOS actual debe tener al menos 32 caracteres.");
  }
  if (!claveNueva || String(claveNueva).trim().length < 32) {
    throw new Error("QATU_CLAVE_DOCUMENTOS_NUEVA debe tener al menos 32 caracteres.");
  }
  if (claveActual.trim() === claveNueva.trim()) {
    throw new Error("La clave nueva debe ser distinta de la actual.");
  }
  const kVieja = derivarClave(claveActual.trim());
  const kNueva = derivarClave(claveNueva.trim());

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: docs } = await client.query(
      "SELECT id, encrypted_blob, iv, auth_tag, key_version FROM driver_documents FOR UPDATE",
    );
    for (const d of docs) {
      const plano = descifrar(d.encrypted_blob, d.iv, d.auth_tag, kVieja);
      const enc = cifrar(plano, kNueva);
      await client.query(
        "UPDATE driver_documents SET encrypted_blob=$2, iv=$3, auth_tag=$4, key_version=$5 WHERE id=$1",
        [d.id, enc.cifrado, enc.iv, enc.tag, (d.key_version ?? 1) + 1],
      );
    }

    const { rows: totps } = await client.query(
      "SELECT login, secret_enc, iv, auth_tag, key_version FROM admin_totp FOR UPDATE",
    );
    for (const t of totps) {
      const plano = descifrar(
        Buffer.from(t.secret_enc, "base64"),
        Buffer.from(t.iv, "base64"),
        Buffer.from(t.auth_tag, "base64"),
        kVieja,
      );
      const enc = cifrar(plano, kNueva);
      await client.query(
        "UPDATE admin_totp SET secret_enc=$2, iv=$3, auth_tag=$4, key_version=$5 WHERE login=$1",
        [t.login, enc.cifrado.toString("base64"), enc.iv.toString("base64"), enc.tag.toString("base64"), (t.key_version ?? 1) + 1],
      );
    }

    await client.query("COMMIT");
    return { documentosRotados: docs.length, totpsRotados: totps.length };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = new pg.Pool({ connectionString: localConnection().href });
  try {
    const res = await rotarClaveDocumentos(
      pool,
      process.env.QATU_CLAVE_DOCUMENTOS,
      process.env.QATU_CLAVE_DOCUMENTOS_NUEVA,
    );
    console.log(JSON.stringify(res));
  } finally {
    await pool.end();
  }
}
