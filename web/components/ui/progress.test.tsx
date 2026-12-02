import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Progress } from "./progress";

test("exposes page counts in the accessible progress bar", () => {
  const markup = renderToStaticMarkup(
    <Progress value={8} max={24} getValueLabel={(value, max) => `${value} de ${max}`} />,
  );

  assert.match(markup, /role="progressbar"/);
  assert.match(markup, /aria-valuenow="8"/);
  assert.match(markup, /aria-valuemax="24"/);
  assert.match(markup, /aria-valuetext="8 de 24"/);
  assert.doesNotMatch(renderToStaticMarkup(<Progress value={null} />), /aria-valuenow/);
});
