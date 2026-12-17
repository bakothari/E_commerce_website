const Store = require("../models/Store");
const User = require("../models/User");

// populate("manager", "name email") -> sends { _id, name, email } instead of only an id
const managerFields = "name email";

const createStore = async (req, res) => {
    try {
        let { name, code, manager, phone, address, location, serviceRadius } = req.body;
        const { coordinates, error: coordError } = readCoordinates(req.body);

        if (coordError) {
            return res.status(400).json({ message: coordError });
        }
        if (!name || !code) {
            return res.status(400).json({
                message: "Name and code are required"
            });
        }

        let existingStore = await Store.findOne({ code });

        if (existingStore) {
            return res.status(409).json({
                message: "Store code already exists"
            });
        }

        // manager is optional, but if sent it must be a real user
        if (manager) {
            let managerDoc = await User.findById(manager);

            if (!managerDoc) {
                return res.status(400).json({
                    message: "Invalid manager"
                });
            }
        }

        let store = await Store.create({
            name,
            code,
            manager: manager || undefined,
            phone,
            address,
            location,
            serviceRadius,
            coordinates,
        });

        store = await store.populate("manager", managerFields);

        return res.status(201).json({
            message: "Store created successfully",
            store: store
        });

    } catch (err) {
        console.log("Store creation error:", err);

        return res.status(500).json({
            message: err.message || "Store creation failed"
        });
    }
};

const getallStore = async (req, res) => {
    try {

        let stores = await Store.find().populate("manager", managerFields);

        return res.status(200).json({
            stores: stores
        });

    }
    catch (err) {
        console.log(err);

        return res.status(500).json({
            message: "Stores not found"
        });
    }
};

const getStoreById = async (req, res) => {
    try {

        let store = await Store.findById(req.params.id)
            .populate("manager", managerFields);

        if (!store) {
            return res.status(404).json({
                message: "Store not found"
            });
        }

        return res.status(200).json({
            store: store
        });

    }
    catch (err) {
        console.log(err);

        return res.status(500).json({
            message: "Store not found"
        });
    }
};

const updateStore = async (req, res) => {
    try {

        let { name, code, manager, phone, address, location, serviceRadius } = req.body;

        // check the coordinates first
        const { coordinates, error: coordError } = readCoordinates(req.body);

        if (coordError) {
            return res.status(400).json({ message: coordError });
        }

        // code must stay unique (ignore this same store)
        if (code) {
            let duplicate = await Store.findOne({ code, _id: { $ne: req.params.id } });

            if (duplicate) {
                return res.status(409).json({
                    message: "Store code already exists"
                });
            }
        }

        let updateData = {
            name,
            code,
            phone,
            address,
            location,
            serviceRadius
        };

        // only change the coordinates when the form sent them
        if (coordinates) {
            updateData.coordinates = coordinates;
        }

        // empty string = remove manager, id = change manager
        if (manager) {
            let managerDoc = await User.findById(manager);

            if (!managerDoc) {
                return res.status(400).json({
                    message: "Invalid manager"
                });
            }

            updateData.manager = manager;
        } else if (manager === "") {
            updateData.manager = null;
        }

        let store = await Store.findByIdAndUpdate(
            req.params.id,
            updateData,
            { new: true }
        ).populate("manager", managerFields);

        if (!store) {
            return res.status(404).json({
                message: "Store not found"
            });
        }

        return res.status(200).json({
            message: "Store updated successfully",
            store: store
        });

    }
    catch (err) {
        console.log(err);

        return res.status(500).json({
            message: "Store update failed"
        });
    }
};

const deleteStore = async (req, res) => {
    try {

        let store = await Store.findByIdAndDelete(req.params.id);

        if (!store) {
            return res.status(404).json({
                message: "Store not found"
            });
        }

        return res.status(200).json({
            message: "Store deleted successfully"
        });

    }
    catch (err) {
        console.log(err);

        return res.status(500).json({
            message: "Store deletion failed"
        });
    }
};

const viewStore = async (req, res) => {
    let { id } = req.params;

    try {

        let store = await Store.findById(id).populate("manager", managerFields);

        if (!store) {
            return res.status(404).json({
                message: "Store not found"
            });
        }

        return res.status(200).json({
            message: "Store found successfully",
            store: store
        });

    }
    catch (err) {
        console.log(err);

        return res.status(500).json({
            message: "Server error"
        });
    }
};

const storeStatus = async (req, res) => {
    try {

        let { status } = req.body;

        let store = await Store.findByIdAndUpdate(
            req.params.id,
            { status: status },
            { new: true }
        ).populate("manager", managerFields);

        if (!store) {
            return res.status(404).json({
                message: "Store not found"
            });
        }

        return res.status(200).json({
            message: "Status updated successfully",
            store: store
        });

    } catch (err) {
        console.log(err);

        return res.status(500).json({
            message: "Server error"
        });
    }
};
// reads latitude / longitude from the form and checks them
// returns { coordinates } or { error }
const readCoordinates = (body) => {
    const hasLat = body.latitude !== undefined && body.latitude !== "";
    const hasLng = body.longitude !== undefined && body.longitude !== "";

    if (!hasLat && !hasLng) return { coordinates: undefined };   // not sent, leave as it is

    const lat = Number(body.latitude);
    const lng = Number(body.longitude);

    if (!hasLat || !hasLng || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        return { error: "Latitude and longitude must both be numbers" };
    }

    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return { error: "Latitude must be -90 to 90 and longitude -180 to 180" };
    }

    return { coordinates: { lat, lng } };
};
module.exports = {
    createStore,
    getallStore,
    getStoreById,
    updateStore,
    deleteStore,
    viewStore,
    storeStatus
};