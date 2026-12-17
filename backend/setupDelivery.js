require("dotenv").config();
const db = require("./db/db");
require("./models/User");          // needed so the partner's user can be loaded
const Store = require("./models/Store");
const DeliveryPartner = require("./models/DeliveryPartner");

const userId = process.argv[2];

if (!userId) {
    console.log("Usage: node setupDelivery.js <userId>");
    process.exit(1);
}

(async () => {
    await db();

    // Goregaun, Mumbai (approximate). Use your store's exact spot from Google Maps.
    const STORE = { lat: 19.1663, lng: 72.8526 };

    // a spot very close to the store, so the radius check passes
    const PARTNER = { lat: 19.1700, lng: 72.8550 };

    await Store.updateOne({ code: "STR001" }, { $set: { coordinates: STORE } });
    console.log("Store coordinates saved");

    await DeliveryPartner.findOneAndUpdate(
        { user: userId },
        {
            $set: {
                vehicleType: "bike",
                vehicleNumber: "MH00TEST0001",
                drivingLicenseNumber: "TEST-LICENSE-001",
                currentLocation: PARTNER,
                isOnline: true,
                isAvailable: true,
                status: "ACTIVE"
            }
        },
        { upsert: true, new: true }
    );
    console.log("Partner saved and set online");

    process.exit(0);
})();