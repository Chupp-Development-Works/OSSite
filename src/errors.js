/** A problem the person can do something about. Its message is shown to them as it is. */
export class SiteError extends Error {
  constructor(message, status = 400, code = "invalid") {
    super(message);
    this.status = status;
    this.code = code;
  }
}
