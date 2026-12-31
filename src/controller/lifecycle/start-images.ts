import { assertNever, Bug } from "../../shared/bug";
import type { StoredCustomImage } from "../../shared/custom-image";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { StartedImages } from "../../shared/records/lifecycle-data";
import { type ProjectRecord, workspaceKind } from "../../shared/records/projects";
import { ensureEngineImage } from "../images/engine-image-set";
import type { ImageBuilder } from "../images/image-builder";
import { ensureWorkspaceImages, type ImageProgress } from "../images/image-set";
import type { ProductBuild } from "../images/product-build";
import { selectImage } from "../images/select-image";
import type { LifecycleHost, StartContext } from "./start";

export type StartImages = (context: StartContext) => Promise<Outcome<StartedImages>>;

function customImageOf(project: ProjectRecord): StoredCustomImage | undefined {
  const name = project.settings.image;
  if (typeof name !== "string" || name === "") {
    return undefined;
  }
  const digest = project.imageDigest;
  if (typeof digest !== "string" || digest === "") {
    return undefined;
  }
  const at = project.imageDigestAt;
  if (typeof at !== "number") {
    return undefined;
  }
  return { name, digest, at };
}

export function productImages(
  builder: ImageBuilder,
  values: (host: LifecycleHost) => Promise<Outcome<ProductBuild, string>>,
): StartImages {
  return async (context: StartContext): Promise<Outcome<StartedImages>> => {
    const stored = context.deps.store.get(workspaceKind, [context.workspaceId]);
    if (!stored.found) {
      return failure("absent", `There is no workspace ${context.workspaceId}.`);
    }
    const record = stored.item;
    const storedImages = record.lifecycle?.images;
    const nested = record.startSettings.nested === true;

    let newerImages = true;
    let project: ProjectRecord | undefined;
    if (context.kind === "other_start") {
      const storedProject = context.deps.projects.get(record.projectId);
      if (!storedProject.found) {
        return failure("project_absent", `There is no project ${record.projectId}.`);
      }
      project = storedProject.item;
      newerImages = project.settings.newerImages !== false;
    }

    if (context.kind === "other_start" && !newerImages) {
      const names =
        storedImages === undefined
          ? undefined
          : nested
            ? storedImages.engine === undefined
              ? undefined
              : [storedImages.workspace, storedImages.helper, storedImages.engine]
            : [storedImages.workspace, storedImages.helper];
      let lastImage: "present" | "absent" | "not_known" = "absent";
      if (names !== undefined) {
        lastImage = "present";
        for (const name of names) {
          const inspected = await context.host.engine.inspect("image", name);
          switch (inspected.kind) {
            case "success":
              if (!inspected.value.found && lastImage !== "not_known") {
                lastImage = "absent";
              }
              break;
            case "failure":
            case "unknown":
              lastImage = "not_known";
              break;
            default:
              return assertNever(inspected);
          }
        }
      }
      const selected = selectImage({
        workspace: record.name,
        start: context.kind,
        newerImages,
        currentName: storedImages?.workspace ?? "",
        ...(storedImages === undefined ? {} : { lastName: storedImages.workspace }),
        lastImage,
      });
      switch (selected.kind) {
        case "failure":
          return selected;
        case "unknown":
          return selected;
        case "success": {
          if (storedImages === undefined) {
            throw new Bug("the image selection chose an image without an image of the last start");
          }
          if (nested && storedImages.engine === undefined) {
            throw new Bug(
              "the image selection chose an engine image without an engine image of the last start",
            );
          }
          return success({
            workspace: selected.value.name,
            helper: storedImages.helper,
            ...(nested && storedImages.engine !== undefined ? { engine: storedImages.engine } : {}),
          });
        }
        default:
          return assertNever(selected);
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

    const valuesResult = await values(context.host);
    switch (valuesResult.kind) {
      case "success":
        break;
      case "failure":
        return failure(valuesResult.reason, valuesResult.message, valuesResult.externalText);
      case "unknown":
        return unknown(valuesResult.cause, valuesResult.message, valuesResult.externalText);
      default:
        return assertNever(valuesResult);
    }
    const product = valuesResult.value;
    if (project === undefined) {
      const storedProject = context.deps.projects.get(record.projectId);
      if (storedProject.found) {
        project = storedProject.item;
      }
    }
    const custom = project === undefined ? undefined : customImageOf(project);
    const built = await ensureWorkspaceImages(builder, {
      hostId: context.host.host.id,
      engine: context.host.access,
      ...product,
      signal: context.signal,
      onProgress,
      ...(custom === undefined ? {} : { custom }),
    });
    switch (built.kind) {
      case "success": {
        let engineName: string | undefined;
        if (nested) {
          const status = context.host.status();
          if (status.facts === undefined) {
            return unknown("no_answer", "The host was not examined.");
          }
          const engineImage = await ensureEngineImage(builder, {
            hostId: context.host.host.id,
            engine: context.host.access,
            settings: product.settings,
            facts: status.facts,
            signal: context.signal,
          });
          switch (engineImage.kind) {
            case "success":
              engineName = engineImage.value;
              break;
            case "failure":
            case "unknown":
              return engineImage;
            default:
              return assertNever(engineImage);
          }
        }
        const selected = selectImage({
          workspace: record.name,
          start: context.kind,
          newerImages,
          currentName: built.value.workspace,
          ...(storedImages === undefined ? {} : { lastName: storedImages.workspace }),
          lastImage: "not_known",
        });
        switch (selected.kind) {
          case "failure":
            return selected;
          case "unknown":
            return selected;
          case "success":
            return success({
              workspace: selected.value.name,
              helper: built.value.helper,
              ...(engineName === undefined ? {} : { engine: engineName }),
            });
          default:
            return assertNever(selected);
        }
      }
      case "failure":
        return built;
      case "unknown":
        return built;
      default:
        return assertNever(built);
    }
  };
}
