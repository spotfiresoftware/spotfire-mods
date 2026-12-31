/**
 * What the mod draws, in plain values: no Spotfire types, so the drawing can be tested without Spotfire.
 */
export interface Model {
    /** The number of categories on the X axis. */
    rowCount: number;
    propertyName: string;
    propertyValue: string;
}

/** What the drawing needs from Spotfire, passed in so that the drawing never touches the Spotfire API. */
export interface Host {
    width: number;
    height: number;
}
