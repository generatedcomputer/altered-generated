/** Whether a letter is set up. Its own module, with no imports, so prompts can ask without a cycle. */
export const hasLetter = (config: { letterPath: string; letterAudioPath: string }): boolean =>
    config.letterPath !== "" && config.letterAudioPath !== ""
