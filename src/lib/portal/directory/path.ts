/** The Directory path to come back to after sign-in, keeping the Online now filter when it was on. */
export function directoryPath(online: string | string[] | undefined): string {
  return online === "1" ? "/portal/directory?online=1" : "/portal/directory";
}
