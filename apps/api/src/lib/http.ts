export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (msg = "Solicitud inválida") => new HttpError(400, msg);
export const unauthorized = (msg = "No autenticado") => new HttpError(401, msg);
export const forbidden = (msg = "Sin permisos") => new HttpError(403, msg);
export const notFound = (msg = "No encontrado") => new HttpError(404, msg);
export const conflict = (msg = "Conflicto") => new HttpError(409, msg);
