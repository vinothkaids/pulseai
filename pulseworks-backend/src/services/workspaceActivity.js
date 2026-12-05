import { WorkspaceActivity } from "../models/WorkspaceActivity.js";

export function publicActivity(activity) {
  return {
    id: activity._id.toString(),
    actorId: activity.actorId.toString(),
    actorName: activity.actorName,
    type: activity.type,
    target: activity.target,
    detail: activity.detail,
    createdAt: activity.createdAt.toISOString(),
  };
}

export async function publishActivity(io, input) {
  const activity = publicActivity(await WorkspaceActivity.create(input));
  io?.to("workspace").emit("workspace:activity", activity);
  return activity;
}
