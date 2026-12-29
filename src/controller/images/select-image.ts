import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success } from "../../shared/outcome";

export type StartKind = "first_start" | "restart_by_person" | "other_start";

export type ImageQuestion = {
  workspace: string;
  start: StartKind;
  newerImages: boolean;
  currentName: string;
  lastName?: string;
  lastImage: "present" | "absent" | "not_known";
};

export type SelectedImage = {
  name: string;
  moves: boolean;
};

type SelectFailure = "last_image_absent" | "last_image_not_known";

function select(question: ImageQuestion, name: string): Outcome<SelectedImage, SelectFailure> {
  return success({
    name,
    moves: question.lastName !== undefined && name !== question.lastName,
  });
}

function absentFailure(question: ImageQuestion): Outcome<SelectedImage, SelectFailure> {
  return failure(
    "last_image_absent",
    `The image of the last start is not on the host. Run "manamurl restart ${question.workspace}" to move the workspace to the current image.`,
  );
}

function selectOtherStart(question: ImageQuestion): Outcome<SelectedImage, SelectFailure> {
  if (question.newerImages) {
    return select(question, question.currentName);
  }
  if (question.lastName === undefined) {
    return absentFailure(question);
  }
  const lastName = question.lastName;
  switch (question.lastImage) {
    case "present":
      return select(question, lastName);
    case "absent":
      return absentFailure(question);
    case "not_known":
      return failure(
        "last_image_not_known",
        "The host did not tell if the image of the last start is there. Examine the host, then start the workspace again.",
      );
    default:
      return assertNever(question.lastImage);
  }
}

export function selectImage(question: ImageQuestion): Outcome<SelectedImage, SelectFailure> {
  switch (question.start) {
    case "first_start":
    case "restart_by_person":
      return select(question, question.currentName);
    case "other_start":
      return selectOtherStart(question);
    default:
      return assertNever(question.start);
  }
}
