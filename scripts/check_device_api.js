#!/usr/bin/env node
"use strict";

const path = require("path");
const { loadTypeScriptModule } = require("./load_typescript_module");

const transport = loadTypeScriptModule(path.resolve(__dirname, "..", "tests", "web", "device_api.test.ts"));
const configApi = loadTypeScriptModule(path.resolve(__dirname, "..", "tests", "web", "config_api.test.ts"));

transport.runDeviceApiTests()
  .then(() => configApi.runConfigApiTests())
  .then(() => {
    console.log("Typed device API transport tests passed.");
  })
  .catch((error) => {
    console.error(error && error.stack ? error.stack : error);
    process.exit(1);
  });
