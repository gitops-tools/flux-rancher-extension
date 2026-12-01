# `publish-pkgs` prints a `tar` error on Linux

Building a container image with `yarn publish-pkgs -c ...` prints errors like these, and then carries on and builds the image anyway:

```
tar: */*.tgz: Cannot open: No such file or directory
tar: Error is not recoverable: exiting now
.../extension/publish: line 269: md5: command not found
Error: open .../tmp/Chart.yaml: no such file or directory
```

They are harmless for this project. The image is built and works. This page explains where they come from, how this repo avoids them, and the fix to send upstream.

## What is going wrong

The script is `node_modules/@rancher/shell/scripts/extension/publish`, from `rancher/dashboard`. Before it builds anything, it runs a step called "Checking existing charts for updates". That step re-checks Helm chart archives in `assets/`, and it only matters when you publish a chart repository to GitHub Pages. It still runs in container mode, and it has two bugs.

1. **Empty-folder glob.** The loops are `for FOLDER_NAME in */` and `for CHART_ARCHIVE in ${EXT_NAME}/*.tgz`. When `assets/` has nothing in it, bash does not expand the pattern. It passes the literal text `*/` to the loop, so the loop runs once on `*/*.tgz`. That gives the `tar` error, and then `yq` fails because the `Chart.yaml` it expected was never extracted.
2. **macOS-only command.** The step uses `md5 -q`. Linux has `md5sum` and no `md5`, so you get `md5: command not found`. With real archives the two checksums would both be empty and compare equal, so the check would never notice a change.

Nothing stops the script, because `set -eo pipefail` is commented out in it ("because of a Harvester issue"). That is why the image still gets built.

Deleting `assets/` and `charts/` does not help. An empty `assets/` is exactly what triggers bug 1.

## What this repo does

`package.json` has a script that passes `-n` ("do not check for updates to existing Charts"), which skips the whole step:

```bash
yarn publish-image -r <registry> -o <org> [-p]
```

It is `publish-pkgs -c -n`, so it takes the same flags. See [installing.md](installing.md#1-build-the-container-image).

Verified with a throwaway image name: no errors, exit code 0, and the image builds.

## The upstream fix

Editing the script under `node_modules` does not last, since the next `yarn install` overwrites it. The fix belongs in `rancher/dashboard`. It does two things: turn on `nullglob` around the loops so an empty folder runs zero iterations, and add a `file_md5` helper that falls back to `md5sum`.

I tested this against the current script. Run on Linux with an empty `assets/`, the unpatched script prints the errors above and the patched one prints none. Both build the image. The paths in the diff are relative to `scripts/extension/` in the `rancher/dashboard` repo, so check the line numbers against the version you patch.

```diff
--- a/scripts/extension/publish
+++ b/scripts/extension/publish
@@ -229,6 +229,11 @@
   fi
 fi
 
+file_md5() {
+  # `md5 -q` is macOS only; Linux has md5sum.
+  if command -v md5 >/dev/null; then md5 -q "$1"; else md5sum "$1" | cut -d' ' -f1; fi
+}
+
 ASSETS=${BASE_DIR}/assets
 CHARTS=${BASE_DIR}/charts
 mkdir -p ${ASSETS}
@@ -255,6 +260,7 @@
 if [ "${UPDATE_OLD_PACKAGES}" = "true" ]; then
   pushd ${ASSETS} > /dev/null
   echo -e "${CYAN}${BOLD}Checking existing charts for updates ...${RESET}"
+  shopt -s nullglob
 
   for FOLDER_NAME in */ ; do
     EXT_NAME=${FOLDER_NAME::${#FOLDER_NAME}-1}
@@ -266,7 +272,7 @@
       # path in chart may be different to tar file name, so extratct the Chart.yaml file to the top-level folder
       tar --strip-components=1 -C ${TMP} -xf ${CHART_ARCHIVE} */Chart.yaml
 
-      EXISTING_MD5=$(md5 -q ${TMP}/Chart.yaml)
+      EXISTING_MD5=$(file_md5 ${TMP}/Chart.yaml)
       VERSION=$(yq eval .version ${TMP}/Chart.yaml)
 
       CHART_FOLDER=${CHARTS}/${EXT_NAME}/${VERSION}
@@ -287,7 +293,7 @@
 
         # path in chart may be different to tar file name, so extratct the Chart.yaml file to the top-level folder
         tar --strip-components=1 -C ${TMP} -xf ${TMP}/tmp_chart/${FILENAME} */Chart.yaml
-        LATEST_MD5=$(md5 -q ${TMP}/Chart.yaml)
+        LATEST_MD5=$(file_md5 ${TMP}/Chart.yaml)
 
         rm -f $TMP/tmp_chart/${FILENAME}
 
@@ -307,6 +313,7 @@
     done
   done
 
+  shopt -u nullglob
   popd > /dev/null
 fi
 
```

The patch only suppresses the errors. It does not change what the step does when `assets/` really contains charts, and I have not tested that case.
