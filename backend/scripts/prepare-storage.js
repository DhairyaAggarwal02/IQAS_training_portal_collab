require("dotenv").config();

const { preparePrivateStorage } = require("../src/services/storageHealth.service");

preparePrivateStorage()
  .then(root => console.log(`IQAS private storage is prepared at ${root}.`))
  .catch(error => {
    console.error(`Private storage preparation failed: ${error.message}`);
    process.exitCode = 1;
  });
