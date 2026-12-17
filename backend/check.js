require("dotenv").config();
const db = require("./db/db");
const DeliveryPartner = require("./models/DeliveryPartner");
const Store = require("./models/Store");

(async () => {
    await db();

    const partners = await DeliveryPartner.find().lean();
    console.log("PARTNERS:", partners.length);
    partners.forEach((p) =>
        console.log(p._id, "status:", p.status, "online:", p.isOnline,
            "available:", p.isAvailable, "location:", JSON.stringify(p.currentLocation))
    );

    const store = await Store.findOne().lean();
    console.log("STORE:", JSON.stringify(store, null, 2));

    process.exit(0);
})();