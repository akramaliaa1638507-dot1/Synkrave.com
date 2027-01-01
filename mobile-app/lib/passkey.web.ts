/** The mobile project's web export has no native module. The website has its own passkey screens. */
export const passkeysSupported = (): boolean => false;

export const createPasskey = async (_options: unknown): Promise<unknown> => {
  throw new Error("Passkeys are not available here.");
};

export const getPasskey = createPasskey;
