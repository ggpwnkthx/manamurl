import { assertNever } from "./bug";
import { ABSENT, type Found, found } from "./outcome";
import { isAllowlistName } from "./project-settings";
import { parseRegistryAddress } from "./registry-address";

export type GlobalSettings = {
  baseImage?: string;
  build: { network?: string; registry: string; caFile?: string };
  allow: string[];
  modelCatalog: string;
  usageBias: Record<string, unknown>;
  automaticMoves: boolean;
  releaseCheck: boolean;
  keptTextDays: number;
  defaultSkillRepos?: boolean;
};

const DEFAULT_ALLOW = [
  "registry.npmjs.org",
  "pypi.org",
  "files.pythonhosted.org",
  "crates.io",
  "static.crates.io",
  "index.crates.io",
  "proxy.golang.org",
  "sum.golang.org",
];

export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  build: { registry: "https://registry.npmjs.org" },
  allow: [...DEFAULT_ALLOW],
  modelCatalog: "https://models.dev/api.json",
  usageBias: {},
  automaticMoves: true,
  releaseCheck: false,
  keptTextDays: 90,
};

export type SettingError = { setting: string; cause: string };

export type ParsedSettings = {
  settings: Found<GlobalSettings>;
  errors: SettingError[];
  unknownNames: string[];
};

const NOT_OBJECT: SettingError = {
  setting: "file",
  cause: "The file is not a JSON object.",
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mustBe(permitted: string): string {
  return `The value must be ${permitted}.`;
}

function isModelCatalog(value: unknown): value is string {
  if (value === "off") {
    return true;
  }
  if (typeof value !== "string" || !URL.canParse(value)) {
    return false;
  }
  const url = new URL(value);
  return url.protocol === "http:" || url.protocol === "https:";
}

function parseRegistry(value: unknown, errors: SettingError[]): string | undefined {
  if (typeof value !== "string") {
    errors.push({
      setting: "build.registry",
      cause: "The address of the package registry is not valid.",
    });
    return undefined;
  }
  const result = parseRegistryAddress(value);
  switch (result.kind) {
    case "success":
      return result.value;
    case "failure":
      errors.push({ setting: "build.registry", cause: result.message });
      return undefined;
    case "unknown":
      errors.push({ setting: "build.registry", cause: result.message });
      return undefined;
    default:
      return assertNever(result);
  }
}

export function parseGlobalSettings(text: string): ParsedSettings {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { settings: ABSENT, errors: [{ ...NOT_OBJECT }], unknownNames: [] };
  }
  if (!isObject(parsed)) {
    return { settings: ABSENT, errors: [{ ...NOT_OBJECT }], unknownNames: [] };
  }

  const errors: SettingError[] = [];
  const unknownNames: string[] = [];
  const settings: GlobalSettings = {
    build: { registry: DEFAULT_GLOBAL_SETTINGS.build.registry },
    allow: [...DEFAULT_GLOBAL_SETTINGS.allow],
    modelCatalog: DEFAULT_GLOBAL_SETTINGS.modelCatalog,
    usageBias: { ...DEFAULT_GLOBAL_SETTINGS.usageBias },
    automaticMoves: DEFAULT_GLOBAL_SETTINGS.automaticMoves,
    releaseCheck: DEFAULT_GLOBAL_SETTINGS.releaseCheck,
    keptTextDays: DEFAULT_GLOBAL_SETTINGS.keptTextDays,
  };

  for (const [key, value] of Object.entries(parsed)) {
    switch (key) {
      case "baseImage":
        if (typeof value === "string" && /^[a-z0-9][A-Za-z0-9._:/@-]{0,250}$/.test(value)) {
          settings.baseImage = value;
        } else {
          errors.push({ setting: "baseImage", cause: mustBe("an image name") });
        }
        break;
      case "build":
        if (!isObject(value)) {
          errors.push({ setting: "build", cause: mustBe("an object") });
          break;
        }
        for (const [buildKey, buildValue] of Object.entries(value)) {
          switch (buildKey) {
            case "network":
              if (
                typeof buildValue === "string" &&
                !/\s/.test(buildValue) &&
                !buildValue.startsWith("-")
              ) {
                settings.build.network = buildValue;
              } else {
                errors.push({
                  setting: "build.network",
                  cause: mustBe("a network name without white space that does not start with -"),
                });
              }
              break;
            case "registry": {
              const registry = parseRegistry(buildValue, errors);
              if (registry !== undefined) {
                settings.build.registry = registry;
              }
              break;
            }
            case "caFile":
              if (typeof buildValue === "string" && buildValue.startsWith("/")) {
                settings.build.caFile = buildValue;
              } else {
                errors.push({ setting: "build.caFile", cause: mustBe("an absolute path") });
              }
              break;
            default:
              unknownNames.push(`build.${buildKey}`);
              break;
          }
        }
        break;
      case "allow":
        if (
          Array.isArray(value) &&
          value.every((entry) => typeof entry === "string" && isAllowlistName(entry))
        ) {
          settings.allow = value;
        } else {
          errors.push({ setting: "allow", cause: mustBe("a list of names") });
        }
        break;
      case "modelCatalog":
        if (isModelCatalog(value)) {
          settings.modelCatalog = value;
        } else {
          errors.push({
            setting: "modelCatalog",
            cause: mustBe("an http or https address, or off"),
          });
        }
        break;
      case "usageBias":
        if (isObject(value)) {
          settings.usageBias = value;
        } else {
          errors.push({ setting: "usageBias", cause: mustBe("an object") });
        }
        break;
      case "automaticMoves":
        if (typeof value === "boolean") {
          settings.automaticMoves = value;
        } else {
          errors.push({ setting: "automaticMoves", cause: mustBe("true or false") });
        }
        break;
      case "releaseCheck":
        if (typeof value === "boolean") {
          settings.releaseCheck = value;
        } else {
          errors.push({ setting: "releaseCheck", cause: mustBe("true or false") });
        }
        break;
      case "keptTextDays":
        if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 3650) {
          settings.keptTextDays = value;
        } else {
          errors.push({ setting: "keptTextDays", cause: mustBe("an integer from 0 to 3650") });
        }
        break;
      case "defaultSkillRepos":
        if (typeof value === "boolean") {
          settings.defaultSkillRepos = value;
        } else {
          errors.push({ setting: "defaultSkillRepos", cause: mustBe("true or false") });
        }
        break;
      default:
        unknownNames.push(key);
        break;
    }
  }

  if (errors.length > 0) {
    return { settings: ABSENT, errors, unknownNames };
  }
  return { settings: found(settings), errors, unknownNames };
}
