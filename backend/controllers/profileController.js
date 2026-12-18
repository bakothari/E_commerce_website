const User = require("../models/User");

const getProfile = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select("-password -otp");

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        res.status(200).json({
            message: "Profile fetched successfully",
            user
        });

    } catch (error) {
        res.status(500).json({
            message: error.message
        });
    }
};

// Only the fields that were really sent are changed. Before, a field that was not sent
// (for example address, from the customer page) could be written as empty.
const updateProfile = async (req, res) => {
    try {
        const { name, mobile, address } = req.body;

        const changes = {};

        if (name !== undefined) {
            const clean = String(name).trim();

            if (!clean) {
                return res.status(400).json({ message: "Name can not be empty" });
            }

            changes.name = clean;
        }

        if (mobile !== undefined) {
            changes.mobile = String(mobile).trim();
        }

        if (address !== undefined) {
            changes.address = address;
        }

        if (Object.keys(changes).length === 0) {
            return res.status(400).json({ message: "Nothing to update" });
        }

        const user = await User.findByIdAndUpdate(
            req.user.id,
            { $set: changes },
            {
                new: true,
                runValidators: true
            }
        ).select("-password -otp");

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        res.status(200).json({
            message: "Profile updated successfully",
            user
        });

    } catch (error) {
        // a value the model does not accept (for example a mobile that is too short)
        if (error.name === "ValidationError") {
            return res.status(400).json({ message: error.message });
        }

        res.status(500).json({
            message: error.message
        });
    }
};

module.exports = {
    getProfile,
    updateProfile
};