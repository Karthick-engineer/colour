export { DocumentModel } from "./model";
export { createSession, getOrt } from "./session";
export { toNCHWFloat32, toPredictions, softmax } from "./preprocess";

import { DocumentModel } from "./model";

// Cache a single loaded model across conversions.
let modelPromise: Promise<DocumentModel> | null = null;

/** Load (once) the document model used by the app. */
export function getDocumentModel(): Promise<DocumentModel> {
  if (!modelPromise) modelPromise = DocumentModel.load();
  return modelPromise;
}
