import { prepareOutreach } from "./content-work.mjs";
import { prepareChannels } from "./channels.mjs";

export function outreachDraft(input) {
  return prepareOutreach(input);
}

export function channelDrafts(input) {
  return { artifact: "channel_drafts", ...prepareChannels(input) };
}
