import { StorageError } from '@shared/index.js';

export const storageError = (operation: string, cause: unknown): StorageError =>
  cause instanceof StorageError
    ? cause
    : new StorageError(`storage/${operation}`, `IndexedDB storage operation failed: ${operation}`, {
        cause,
      });

export const wrapStorageError = (operation: string, cause: unknown): never => {
  throw storageError(operation, cause);
};

export const withStorageError = async <Result>(
  operation: string,
  work: () => Promise<Result>,
): Promise<Result> => {
  try {
    return await work();
  } catch (cause) {
    return wrapStorageError(operation, cause);
  }
};
