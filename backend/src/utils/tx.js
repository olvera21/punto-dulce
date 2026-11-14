const { sql } = require('../config/db');

/**
 * Ejecuta `fn(tx)` dentro de una transacción.
 *  - Si `fn` termina bien, hace COMMIT.
 *  - Si lanza cualquier error, hace ROLLBACK una sola vez (de forma segura,
 *    aunque SQL Server ya la haya abortado) y vuelve a lanzar el error
 *    ORIGINAL, para que el cliente reciba el mensaje correcto (ej. 404/400)
 *    y no un "Transaction has not begun" que lo tape.
 *
 * Dentro de `fn` nunca se debe llamar a tx.rollback() a mano: basta con
 * lanzar un ApiError.
 */
async function withTransaction(pool, fn) {
  const tx = new sql.Transaction(pool);
  await tx.begin();
  let result;
  try {
    result = await fn(tx);
  } catch (err) {
    try { await tx.rollback(); } catch (_) { /* ya estaba cerrada/abortada */ }
    throw err;
  }
  await tx.commit();
  return result;
}

module.exports = { withTransaction };
