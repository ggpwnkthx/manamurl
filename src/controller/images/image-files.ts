import baseContainerfile from "../../../images/base/Containerfile" with { type: "text" };
import engineContainerfile from "../../../images/engine/Containerfile" with { type: "text" };
import engineStartSh from "../../../images/engine/start.sh" with { type: "text" };
import helperContainerfile from "../../../images/helper/Containerfile" with { type: "text" };
import addAgentUserSh from "../../../images/scripts/add-agent-user.sh" with { type: "text" };
import bundleProgramsSh from "../../../images/scripts/bundle-programs.sh" with { type: "text" };
import checkSystemSh from "../../../images/scripts/check-system.sh" with { type: "text" };
import fetchClientsSh from "../../../images/scripts/fetch-clients.sh" with { type: "text" };
import fetchPackageSh from "../../../images/scripts/fetch-package.sh" with { type: "text" };
import installPackagesSh from "../../../images/scripts/install-packages.sh" with { type: "text" };
import prepareCustomSh from "../../../images/scripts/prepare-custom.sh" with { type: "text" };
import workspaceContainerfile from "../../../images/workspace/Containerfile" with { type: "text" };
import customContainerfile from "../../../images/workspace/custom.Containerfile" with {
  type: "text",
};

export const ADD_AGENT_USER_SH: string = addAgentUserSh;
export const BASE_CONTAINERFILE: string = baseContainerfile;
export const BUNDLE_PROGRAMS_SH: string = bundleProgramsSh;
export const CHECK_SYSTEM_SH: string = checkSystemSh;
export const CUSTOM_CONTAINERFILE: string = customContainerfile;
export const ENGINE_CONTAINERFILE: string = engineContainerfile;
export const ENGINE_START_SH: string = engineStartSh;
export const FETCH_CLIENTS_SH: string = fetchClientsSh;
export const FETCH_PACKAGE_SH: string = fetchPackageSh;
export const HELPER_CONTAINERFILE: string = helperContainerfile;
export const INSTALL_PACKAGES_SH: string = installPackagesSh;
export const PREPARE_CUSTOM_SH: string = prepareCustomSh;
export const WORKSPACE_CONTAINERFILE: string = workspaceContainerfile;
