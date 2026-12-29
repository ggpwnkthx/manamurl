import { expect, test } from "bun:test";
import { type ImageQuestion, type StartKind, selectImage } from "./select-image";

const lastImages = ["present", "absent", "not_known"] as const;

function question(overrides: Partial<ImageQuestion>): ImageQuestion {
  return {
    workspace: "shop",
    start: "other_start",
    newerImages: true,
    currentName: "b",
    lastName: "a",
    lastImage: "present",
    ...overrides,
  };
}

test("IMG-27: a start uses the current image if the project permits it", () => {
  expect(
    selectImage(
      question({
        start: "other_start",
        newerImages: true,
        currentName: "b",
        lastName: "a",
      }),
    ),
  ).toEqual({ kind: "success", value: { name: "b", moves: true } });
});

test("IMG-48: a start keeps the last image if the project does not permit it", () => {
  expect(
    selectImage(
      question({
        start: "other_start",
        newerImages: false,
        currentName: "b",
        lastName: "a",
        lastImage: "present",
      }),
    ),
  ).toEqual({ kind: "success", value: { name: "a", moves: false } });
});

test("IMG-49: an absent last image refuses the start and offers the move", () => {
  const result = selectImage(
    question({
      workspace: "shop",
      start: "other_start",
      newerImages: false,
      currentName: "b",
      lastName: "a",
      lastImage: "absent",
    }),
  );
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("last_image_absent");
    expect(result.message).toBe(
      'The image of the last start is not on the host. Run "manamurl restart shop" to move the workspace to the current image.',
    );
  }
});

test("IMG-50: the first start and a restart of a person use the current image", () => {
  const kinds: StartKind[] = ["first_start", "restart_by_person"];
  for (const start of kinds) {
    for (const newerImages of [true, false]) {
      for (const lastImage of lastImages) {
        const result = selectImage(
          question({
            start,
            newerImages,
            currentName: "b",
            lastName: "a",
            lastImage,
          }),
        );
        expect(result.kind).toBe("success");
        if (result.kind === "success") {
          expect(result.value.name).toBe("b");
        }
      }
    }
  }
});

test("ENG-10: an image that is not known is not absent", () => {
  const result = selectImage(
    question({
      start: "other_start",
      newerImages: false,
      currentName: "b",
      lastName: "a",
      lastImage: "not_known",
    }),
  );
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("last_image_not_known");
    expect(result.message).not.toContain("manamurl restart");
  }
});
