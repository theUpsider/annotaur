// @requirement FR-037 FR-048 FR-133 FR-178 FR-179

export interface AnnotaurErrorOptions {
  readonly cause?: unknown;
}

export class AnnotaurError extends Error {
  readonly code: string;
  override cause?: unknown;

  constructor(code: string, message: string, options: AnnotaurErrorOptions = {}) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
    if ('cause' in options) {
      this.cause = options.cause;
    }
  }
}

export class DomainError extends AnnotaurError {}
export class StorageError extends AnnotaurError {}
export class MessagingError extends AnnotaurError {}
export class SyncEnvelopeSchemaError extends AnnotaurError {}
export class NetworkError extends AnnotaurError {}
