class Parent {
  run(): string {
    return "parent";
  }
}

export class Child extends Parent {
  run(): string {
    return "child";
  }
}
