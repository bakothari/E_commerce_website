// ================= ADDRESS CONTROLLER =================
// A customer's saved delivery addresses. Everyone only sees and changes their OWN addresses.

const Address = require("../models/Address");

const MAX_ADDRESSES = 3;      // how many addresses one customer can save

const text = (value) => String(value ?? "").trim();

// takes only the fields we allow from the request
const cleanAddress = (body) => ({
    name: text(body.name),
    phone: text(body.phone),
    line1: text(body.line1),
    city: text(body.city),
    state: text(body.state),
    pincode: text(body.pincode),
    type: ["home", "work", "other"].includes(body.type) ? body.type : "home"
});

// returns a message when something is wrong, or null when everything is fine
const checkAddress = (data) => {
    if (!data.name) return "Name is required";
    if (!/^[0-9]{10}$/.test(data.phone)) return "Phone number must be 10 digits";
    if (!data.line1) return "Address is required";
    if (!data.city) return "City is required";
    if (!data.state) return "State is required";
    if (!/^[0-9]{6}$/.test(data.pincode)) return "Pincode must be 6 digits";
    return null;
};


// ---------- MY ADDRESSES (default first) ----------
const getMyAddresses = async (req, res) => {
    try {

        let addresses = await Address.find({ user: req.user.id }).sort({ isDefault: -1, createdAt: -1 });

        return res.status(200).json({
            addresses: addresses,
            maxAddresses: MAX_ADDRESSES
        });

    }
    catch (err) {
        console.log(err);

        return res.status(500).json({ message: "Addresses not found" });
    }
};


// ---------- CREATE ----------
const createAddress = async (req, res) => {
    try {

        let data = cleanAddress(req.body);

        let problem = checkAddress(data);

        if (problem) {
            return res.status(400).json({ message: problem });
        }

        let count = await Address.countDocuments({ user: req.user.id });

        if (count >= MAX_ADDRESSES) {
            return res.status(400).json({
                message: `You can save up to ${MAX_ADDRESSES} addresses. Delete one first.`
            });
        }

        // the first address is the default one
        let makeDefault = count === 0 || req.body.isDefault === true;

        if (makeDefault) {
            await Address.updateMany({ user: req.user.id }, { $set: { isDefault: false } });
        }

        let address = await Address.create({
            ...data,
            user: req.user.id,
            isDefault: makeDefault
        });

        return res.status(201).json({
            message: "Address saved successfully",
            address: address
        });

    }
    catch (err) {
        console.log(err);

        return res.status(500).json({ message: "Address could not be saved" });
    }
};


// ---------- UPDATE ----------
const updateAddress = async (req, res) => {
    try {

        let address = await Address.findOne({ _id: req.params.id, user: req.user.id });

        if (!address) {
            return res.status(404).json({ message: "Address not found" });
        }

        let data = cleanAddress(req.body);

        let problem = checkAddress(data);

        if (problem) {
            return res.status(400).json({ message: problem });
        }

        Object.assign(address, data);
        await address.save();

        return res.status(200).json({
            message: "Address updated successfully",
            address: address
        });

    }
    catch (err) {
        console.log(err);

        return res.status(500).json({ message: "Address update failed" });
    }
};


// ---------- MAKE DEFAULT ----------
const setDefaultAddress = async (req, res) => {
    try {

        let address = await Address.findOne({ _id: req.params.id, user: req.user.id });

        if (!address) {
            return res.status(404).json({ message: "Address not found" });
        }

        await Address.updateMany({ user: req.user.id }, { $set: { isDefault: false } });

        address.isDefault = true;
        await address.save();

        return res.status(200).json({ message: "Default address changed" });

    }
    catch (err) {
        console.log(err);

        return res.status(500).json({ message: "Could not change the default address" });
    }
};


// ---------- DELETE ----------
const deleteAddress = async (req, res) => {
    try {

        let address = await Address.findOne({ _id: req.params.id, user: req.user.id });

        if (!address) {
            return res.status(404).json({ message: "Address not found" });
        }

        await Address.deleteOne({ _id: address._id });

        // if the default one was deleted, the newest remaining address becomes the default
        if (address.isDefault) {
            let remaining = await Address.find({ user: req.user.id }).sort({ createdAt: -1 });

            if (remaining.length > 0) {
                remaining[0].isDefault = true;
                await remaining[0].save();
            }
        }

        return res.status(200).json({ message: "Address deleted successfully" });

    }
    catch (err) {
        console.log(err);

        return res.status(500).json({ message: "Address deletion failed" });
    }
};


module.exports = {
    getMyAddresses,
    createAddress,
    updateAddress,
    setDefaultAddress,
    deleteAddress
};