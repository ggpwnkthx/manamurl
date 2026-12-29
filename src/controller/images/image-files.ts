import baseContainerfile from "../../../images/base/Containerfile" with { type: "text" };
import helperContainerfile from "../../../images/helper/Containerfile" with { type: "text" };
import fetchPackageSh from "../../../images/scripts/fetch-package.sh" with { type: "text" };

export const BASE_CONTAINERFILE: string = baseContainerfile;
export const FETCH_PACKAGE_SH: string = fetchPackageSh;
export const HELPER_CONTAINERFILE: string = helperContainerfile;
