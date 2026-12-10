import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HealthStatus } from "./health-status";

describe("HealthStatus", () => {
  it("shows both services as OK when healthy", () => {
    render(<HealthStatus state="ok" />);
    expect(screen.getByTestId("api-status")).toHaveTextContent("OK");
    expect(screen.getByTestId("database-status")).toHaveTextContent("OK");
  });

  it("shows the database as unreachable when degraded", () => {
    render(<HealthStatus state="degraded" />);
    expect(screen.getByTestId("api-status")).toHaveTextContent("OK");
    expect(screen.getByTestId("database-status")).toHaveTextContent("Unreachable");
  });

  it("shows the API as unreachable when it doesn't answer", () => {
    render(<HealthStatus state="unreachable" />);
    expect(screen.getByTestId("api-status")).toHaveTextContent("Unreachable");
  });
});
