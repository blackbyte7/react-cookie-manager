import {fireEvent, render, screen} from "@testing-library/react";
import App from "./App";

test("renders React Cookie Manager dashboard and navigates tabs", () => {
  render(<App />);
  expect(
      screen.getByRole("heading", {name: /React Cookie Manager/i})
  ).toBeInTheDocument();
  expect(screen.getByRole("heading", {name: /Cookie Dashboard/i})).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", {name: /Consent Settings/i}));
  expect(
      screen.getByRole("heading", {name: /Cookie Consent Management/i})
  ).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", {name: /Documentation/i}));
  expect(screen.getByRole("heading", {name: /Documentation/i})).toBeInTheDocument();
});