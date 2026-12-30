import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import type { BuildSettings } from "../images/base-image";
import type { ImageBuilder } from "../images/image-builder";
import { ensureWorkspaceImages, type ImageProgress } from "../images/image-set";
import { selectImage } from "../images/select-image";
import type { ManamurlFiles } from "../images/workspace-image";
import type { StartContext } from "./start";

export type StartImages = (
  context: StartContext,
) => Promise<Outcome<{ workspace: string; helper: string }>>;

export function productImages(
  builder: ImageBuilder,
  values: () => { settings: BuildSettings; programs: ManamurlFiles },
): StartImages {
  return async (context: StartContext): Promise<Outcome<{ workspace: string; helper: string }>> => {
    const stored = context.deps.store.get(workspaceKind, [context.workspaceId]);
    if (!stored.found) {
      return failure("absent", `There is no workspace ${context.workspaceId}.`);
    }
    const record = stored.item;
    const storedImages = record.lifecycle?.images;

    if (context.kind === "other_start" && storedImages !== undefined) {
      const storedProject = context.deps.projects.get(record.projectId);
      if (!storedProject.found) {
        return failure("project_absent", `There is no project ${record.projectId}.`);
      }
      if (storedProject.item.settings.newerImages === false) {
        const inspected = await context.host.engine.inspect("image", storedImages.workspace);
        let lastImage: "present" | "absent" | "not_known";
        switch (inspected.kind) {
          case "success":
            lastImage = inspected.value.found ? "present" : "absent";
            break;
          case "failure":
          case "unknown":
            lastImage = "not_known";
            break;
          default:
            return assertNever(inspected);
        }
        const selected = selectImage({
          workspace: record.name,
          start: context.kind,
          newerImages: false,
          currentName: storedImages.workspace,
          lastName: storedImages.workspace,
          lastImage,
        });
        switch (selected.kind) {
          case "failure":
            return selected;
          case "unknown":
            return selected;
          case "success":
            return success({
              workspace: storedImages.workspace,
              helper: storedImages.helper,
            });
          default:
            return assertNever(selected);
        }
      }
    }

    const onProgress = (progress: ImageProgress): void => {
      context.deps.logger.log({
        level: "debug",
        event: "image.progress",
        message: `Building the ${progress.type} image.`,
        workspace: context.workspaceId,
        host: context.host.host.id,
        cause: progress.line,
      });
    };

    const built = await ensureWorkspaceImages(builder, {
      hostId: context.host.host.id,
      engine: context.host.access,
      ...values(),
      signal: context.signal,
      onProgress,
    });
    switch (built.kind) {
      case "success":
        return success({
          workspace: built.value.workspace,
          helper: built.value.helper,
        });
      case "failure":
        return built;
      case "unknown":
        return built;
      default:
        return assertNever(built);
    }
  };
}
