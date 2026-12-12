/**
 * Auth routes are lazy and sit outside AdminLayout. Import the same admin
 * surface tokens/layout CSS here so login/register keep the centered card
 * without pulling AdminLayout into the public map boot bundle.
 */
import "../../styles/admin-surfaces.css";
import "../../styles/admin-inputs.css";
import "./authVersionReload";
